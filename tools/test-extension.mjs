import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every reviewed record below is a synthetic page supplied by Fetch.fulfillRequest.
// Never connect these checks to an authenticated browser profile or live records.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extensionPath = path.join(root, 'browser_extension');
const artifactPath = path.join(root, '.tmp', 'extension-tests');
const manifest = JSON.parse(await fs.readFile(path.join(extensionPath, 'manifest.json'), 'utf8'));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

class PipeCDP extends EventEmitter {
  constructor(browser) {
    super();
    this.browser = browser;
    this.nextId = 0;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.stderr = '';
    browser.stderr.on('data', chunk => { this.stderr = (this.stderr + chunk).slice(-12000); });
    browser.stdio[4].on('data', chunk => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      let end;
      while ((end = this.buffer.indexOf(0)) !== -1) {
        const message = JSON.parse(this.buffer.subarray(0, end).toString('utf8'));
        this.buffer = this.buffer.subarray(end + 1);
        if (message.id) {
          const task = this.pending.get(message.id);
          if (!task) continue;
          clearTimeout(task.timer);
          this.pending.delete(message.id);
          if (message.error) task.reject(new Error(`${task.method}: ${JSON.stringify(message.error)}`));
          else task.resolve(message.result);
        } else {
          this.emit('event', message);
        }
      }
    });
    const rejectPending = error => {
      for (const task of this.pending.values()) {
        clearTimeout(task.timer);
        task.reject(error);
      }
      this.pending.clear();
    };
    browser.on('error', rejectPending);
    browser.on('exit', (code, signal) => rejectPending(new Error(`Browser exited (${code ?? signal}). ${this.stderr}`)));
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out. ${this.stderr}`));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer, method });
      const message = { id, method, params };
      if (sessionId) message.sessionId = sessionId;
      this.browser.stdio[3].write(JSON.stringify(message) + '\0', error => {
        if (!error) return;
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      });
    });
  }
}

const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function surveyHTML(reject = false) {
  return `<!doctype html><meta charset="utf-8"><title>Synthetic survey</title>
  <style>body{font:16px sans-serif}button,input{padding:10px;margin:6px}#DivImage img{width:160px;height:120px}</style>
  <body data-pass-clicks="0" data-reject-clicks="0">
  <div>线号：<span id="valLineName">1518</span></div>
  <div>归算线号：<span id="valCalLineName">${reject ? '1519' : '1518'}</span></div>
  <div>点号：<span id="valPointName">1518.5</span></div>
  <div>归算点号：<span id="valCalPointName">1518.5</span></div>
  <input id="snpNPReason" type="text" length="100" value="刷新前的原因">
  <input id="btnUnPass" type="button" value="不通过" onclick="submitReview('reject')">
  <input id="btnPass" type="button" value="通过" onclick="submitReview('pass')">
  <div id="DivImage"><img src="${gif}" alt="synthetic photo"></div>
  <script>
  window.submitReview = function(action) {
    const countKey = action + 'Clicks';
    document.body.dataset[countKey] = String(Number(document.body.dataset[countKey]) + 1);
    document.body.dataset.submittedReason = document.getElementById('snpNPReason').value;
    for (const [id,value] of Object.entries({valLineName:'1660',valCalLineName:'1660',valPointName:'1660.5',valCalPointName:'1660.5'})) {
      document.getElementById(id).textContent = value;
    }
  };
  </script></body>`;
}

function fixture(urlText) {
  const url = new URL(urlText);
  if (url.hostname !== 'www.giseis.com') return '<!doctype html><title>Blocked external request</title>';
  const scenario = url.searchParams.get('case') || 'pass';
  if (scenario.startsWith('video-')) return videoSurveyHTML(scenario);
  if (scenario === 'embedded' || scenario === 'matched-parent' || scenario === 'nonmatched-child') {
    const src = scenario === 'nonmatched-child'
      ? 'https://www.giseis.com/fixtures/review.html?case=pass'
      : 'https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=pass';
    return `<!doctype html><meta charset="utf-8"><title>Synthetic container</title><body><iframe style="width:1100px;height:900px" src="${src}"></iframe></body>`;
  }
  if (url.pathname === '/dashboard/workplace') return '<!doctype html><title>Synthetic workplace</title><body>工作台</body>';
  return surveyHTML(scenario === 'reject' || scenario === 'manual');
}

function videoSurveyHTML(scenario) {
  return surveyHTML().replace('</body>', `<script>
    const scenario = ${JSON.stringify(scenario)};
    const media = document.getElementById('DivImage');
    function showVideo() {
      media.innerHTML = '<video controls preload="none" src="https://www.giseis.com/fixtures/same-point.mp4" style="width:160px;height:120px"></video>';
    }
    if (scenario === 'video-to-photo' || scenario === 'video-unchanged') showVideo();
    window.submitReview = function(action) {
      const countKey = action + 'Clicks';
      const clicks = Number(document.body.dataset[countKey]) + 1;
      document.body.dataset[countKey] = String(clicks);
      if (scenario === 'video-unchanged') {
        // A failed save may leave the player running and calculated values updated.
        document.getElementById('valCalPointName').textContent = '1518.50';
        setInterval(() => media.querySelector('video').setAttribute('data-playback-tick', Date.now()), 200);
        setTimeout(() => {
          const video = media.querySelector('video');
          const source = document.createElement('source');
          source.src = video.getAttribute('src');
          video.appendChild(source);
          video.removeAttribute('src');
          video.poster = ${JSON.stringify(gif)};
        }, 500);
        return;
      }
      if (clicks === 1) {
        if (scenario === 'video-delayed') { setTimeout(showVideo, 9000); return; }
        if (scenario === 'video-to-photo') {
          media.innerHTML = '<img style="width:160px;height:120px" src="${gif}">';
        } else {
          showVideo();
        }
        // The next attachment belongs to the same original line and point.
        return;
      }
      for (const [id,value] of Object.entries({valLineName:'1660',valCalLineName:'1660',valPointName:'1660.5',valCalPointName:'1660.5'})) {
        document.getElementById(id).textContent = value;
      }
    };
  </script></body>`);
}

async function checkVideoCases(cdp, record) {
  for (const scenario of ['video-photo-to-video', 'video-to-photo']) {
    const page = await openPage(cdp, `https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=${scenario}`);
    try {
      await page.waitFor('document.querySelector("#q-media")?.textContent.startsWith("有")');
      await page.evaluate('document.querySelector("#q-count").value="2"; document.querySelector("#q-start").click()');
      await page.waitFor('document.querySelector("#q-results")?.textContent.includes("通过 2") && !document.querySelector("#q-start").disabled', 15000);
      assert.equal(await page.evaluate('document.body.dataset.passClicks'), '2');
      assert.equal(await page.evaluate('document.body.dataset.rejectClicks'), '0');
      record(`${scenario}: same-number attachments continue without duplicate submission or waiting for video buffering`);
    } finally { await page.close(); }
  }
  let delayed = await openPage(cdp, 'https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=video-delayed');
  try {
    await delayed.waitFor('document.querySelector("#q-media")?.textContent === "有照片"');
    await delayed.evaluate('document.querySelector("#q-count").value="1"; document.querySelector("#q-start").click()');
    await delayed.waitFor('document.querySelector("#q-results")?.textContent.includes("通过 1") && !document.querySelector("#q-start").disabled', 16000);
    assert.equal(await delayed.evaluate('document.body.dataset.passClicks'), '1');
    record('video switch delayed by 9 seconds confirms once within the 20-second deadline');
  } finally { await delayed.close(); }
  const page = await openPage(cdp, 'https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=video-unchanged');
  try {
    await page.waitFor('document.querySelector("#q-media")?.textContent === "有视频"');
    await page.evaluate('document.querySelector("#q-count").value="2"; document.querySelector("#q-start").click()');
    await page.waitFor('document.querySelector("#q-auto")?.textContent.includes("提交未确认")', 26000);
    assert.equal(await page.evaluate('document.body.dataset.passClicks'), '1');
    assert.equal(await page.evaluate('document.querySelector("#q-results").textContent'), '通过 0 / 不通过 0');
    assert.deepEqual(page.errors, [`[GISeis V${manifest.version}] 提交后未检测到稳定确认信号`]);
    page.errors.length = 0;
    record('unchanged video and calculated-value refresh do not confirm a save; timeout stops without clicking again');
  } finally { await page.close(); }
}

async function openPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const errors = [];
  const listener = message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Fetch.requestPaused') {
      const { requestId, request } = message.params;
      cdp.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }],
        body: Buffer.from(fixture(request.url)).toString('base64')
      }, sessionId).catch(error => errors.push(error.message));
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map(arg => arg.value || arg.description || '').join(' '));
    }
  };
  cdp.on('event', listener);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.enable', {}, sessionId);
  if (!url.startsWith('chrome-extension://')) {
    // Intercept every network URL, including iframe navigations; none reach the real site.
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'http*', requestStage: 'Request' }] }, sessionId);
  }
  await cdp.send('Page.navigate', { url }, sessionId);
  return {
    sessionId,
    errors,
    async evaluate(expression) {
      const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    },
    async waitFor(expression, timeout = 10000) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const result = await this.evaluate(expression);
        if (result) return result;
        if (errors.length) throw new Error(errors.join('\n'));
        await delay(100);
      }
      throw new Error(`Timed out waiting for: ${expression}\n` + await this.evaluate('document.body.innerText'));
    },
    async close() {
      cdp.off('event', listener);
      await cdp.send('Target.closeTarget', { targetId });
      assert.deepEqual(errors, [], 'Browser page errors');
    }
  };
}

async function checkBrowser(name, executable) {
  await fs.access(executable);
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'giseis-extension-test-'));
  const browser = spawn(executable, [
    '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-sync', '--disable-gpu',
    `--user-data-dir=${profile}`
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const cdp = new PipeCDP(browser);
  const checks = [];
  const record = message => { checks.push(message); console.log(`${name}: PASS ${message}`); };
  let version;
  try {
    version = await cdp.send('Browser.getVersion');
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: extensionPath });
    assert(id, 'The browser must return an installed extension id');
    record(`loaded Manifest V3 package (${version.product}, ${id})`);

    if (process.argv.includes('--video-only')) {
      await checkVideoCases(cdp, record);
      return { browser: name, product: version.product, checks };
    }

    let page = await openPage(cdp, 'https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=reject');
    await page.waitFor('document.querySelector("#q-media")?.textContent === "有照片" && document.querySelector("#snpNPReason")?.value.includes("线号与归算线号不一致")');
    assert.equal(await page.evaluate('document.querySelectorAll("#giseis-qc-helper").length'), 1);
    assert.equal(await page.evaluate('document.body.dataset.rejectClicks'), '0');
    assert.equal(await page.evaluate('document.body.dataset.passClicks'), '0');
    assert.equal(await page.evaluate('typeof window.GISeisQC'), 'undefined', 'Page JavaScript must not receive isolated extension globals');
    await page.evaluate('document.querySelector("#q-count").value="1"; document.querySelector("#q-start").click()');
    await page.waitFor('document.querySelector("#q-results")?.textContent.includes("不通过 1") && !document.querySelector("#q-start").disabled');
    assert.equal(await page.evaluate('document.body.dataset.rejectClicks'), '1');
    assert.equal(await page.evaluate('document.body.dataset.passClicks'), '0');
    assert.match(await page.evaluate('document.body.dataset.submittedReason'), /线号与归算线号不一致/);
    record('new review page: one panel, idle until Start, automatic reason, page onclick reject, confirmed count');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/Fun/OpenCheck_Chk_Sur?case=pass');
    await page.waitFor('document.querySelector("#q-media")?.textContent === "有照片"');
    assert.equal(await page.evaluate('document.querySelector("#snpNPReason").value'), '');
    await page.evaluate('document.querySelector("#q-count").value="1"; document.querySelector("#q-start").click()');
    await page.waitFor('document.querySelector("#q-results")?.textContent.includes("通过 1") && !document.querySelector("#q-start").disabled');
    assert.equal(await page.evaluate('document.body.dataset.passClicks'), '1');
    assert.equal(await page.evaluate('document.body.dataset.rejectClicks'), '0');
    record('legacy review page: reason cleared, page onclick pass, confirmed count');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/html/M_CHK/Q_Check_Survey.html?case=manual');
    await page.waitFor('document.querySelector("#snpNPReason")?.value.includes("线号与归算线号不一致")');
    await page.evaluate('document.querySelector("#snpNPReason").value="人工填写原因"; document.querySelector("#snpNPReason").dispatchEvent(new Event("input",{bubbles:true}))');
    await delay(1100);
    assert.equal(await page.evaluate('document.querySelector("#snpNPReason").value'), '人工填写原因');
    await page.evaluate('document.querySelector("#snpNPReason").value=""; document.querySelector("#snpNPReason").dispatchEvent(new Event("input",{bubbles:true}))');
    await delay(1100);
    assert.equal(await page.evaluate('document.querySelector("#snpNPReason").value'), '');
    await page.evaluate('document.querySelector("#q-count").value="1"; document.querySelector("#q-start").click()');
    await page.waitFor('document.querySelector("#q-auto")?.textContent.includes("已手动清空")');
    assert.equal(await page.evaluate('document.body.dataset.rejectClicks'), '0');
    await page.evaluate('document.querySelector("#snpNPReason").value="现场核实：编号需改正"; document.querySelector("#snpNPReason").dispatchEvent(new Event("input",{bubbles:true})); document.querySelector("#q-start").click()');
    await page.waitFor('document.querySelector("#q-results")?.textContent.includes("不通过 1") && !document.querySelector("#q-start").disabled');
    assert.equal(await page.evaluate('document.body.dataset.submittedReason'), '现场核实：编号需改正');
    record('manual reason editing is retained; clearing pauses without submitting; entered reason resumes');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/dashboard/workplace?case=embedded');
    await page.waitFor('document.querySelector("iframe")?.contentDocument?.querySelector("#q-media")?.textContent === "有照片"');
    assert.equal(await page.evaluate('document.querySelectorAll("#giseis-qc-helper").length'), 0);
    assert.equal(await page.evaluate('document.querySelector("iframe").contentDocument.querySelectorAll("#giseis-qc-helper").length'), 1);
    record('matching review iframe initializes inside an unmatched workplace');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/Fun/OpenCheck_Chk_Sur?case=matched-parent');
    await page.waitFor('document.querySelector("#q-media")?.textContent === "有照片" && document.querySelector("#q-line")?.textContent === "1518"');
    await delay(1100);
    assert.equal(await page.evaluate('document.querySelectorAll("#giseis-qc-helper").length'), 1);
    assert.equal(await page.evaluate('document.querySelector("iframe").contentDocument.querySelectorAll("#giseis-qc-helper").length'), 0);
    record('matching parent + matching child: one parent panel reads child records without duplicate runtime');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/Fun/OpenCheck_Chk_Sur?case=nonmatched-child');
    await page.waitFor('document.querySelector("#q-media")?.textContent === "有照片" && document.querySelector("#q-line")?.textContent === "1518"');
    assert.equal(await page.evaluate('document.querySelector("iframe").contentDocument.querySelectorAll("#giseis-qc-helper").length'), 0);
    record('matching parent still reads fields from a same-origin unmatched child');
    await page.close();

    page = await openPage(cdp, 'https://www.giseis.com/dashboard/workplace');
    await delay(2200);
    assert.equal(await page.evaluate('document.querySelectorAll("#giseis-qc-helper").length'), 0);
    record('unmatched workplace does not start the helper');
    await page.close();

    page = await openPage(cdp, `chrome-extension://${id}/popup.html`);
    await page.waitFor(`document.body.innerText.includes(${JSON.stringify(manifest.version)})`);
    assert.equal(await page.evaluate('chrome.runtime.getManifest().version'), manifest.version);
    assert(await page.evaluate('[...document.querySelectorAll("a")].some(link => link.href === "https://www.giseis.com/html/M_CHK/Q_Check_Survey.html")'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 380, height: 440, deviceScaleFactor: 1, mobile: false }, page.sessionId);
    const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' }, page.sessionId);
    await fs.writeFile(path.join(artifactPath, `${name.toLowerCase()}-popup.png`), Buffer.from(screenshot.data, 'base64'));
    record('popup renders matching manifest version and review-page link without runtime errors');
    await page.close();
    await checkVideoCases(cdp, record);
    return { browser: name, product: version.product, checks };
  } finally {
    await Promise.race([cdp.send('Browser.close').catch(() => {}), delay(2000)]);
    if (browser.exitCode === null) {
      await Promise.race([new Promise(resolve => browser.once('exit', resolve)), delay(2000)]);
    }
    if (browser.exitCode === null) browser.kill();
    const resolved = path.resolve(profile);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()), 'Profile cleanup must stay in the temporary directory');
    assert(path.basename(resolved).startsWith('giseis-extension-test-'), 'Unexpected temporary profile name');
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(error => {
      console.warn(`Temporary profile cleanup deferred (${resolved}): ${error.message}`);
    });
  }
}

await fs.mkdir(artifactPath, { recursive: true });
const selected = process.argv.find(arg => arg.startsWith('--browser='))?.split('=')[1] || 'all';
assert(['all', 'chrome', 'edge'].includes(selected), 'Use --browser=chrome, --browser=edge, or --browser=all');
const browsers = [
  ['Chrome', process.env.GISEIS_TEST_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
  ['Edge', process.env.GISEIS_TEST_EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
];
const results = [];
for (const [name, executable] of browsers) {
  if (selected !== 'all' && selected !== name.toLowerCase()) continue;
  results.push(await checkBrowser(name, executable));
}
await fs.writeFile(path.join(artifactPath, 'last-result.json'), JSON.stringify({
  version: manifest.version,
  testedAt: new Date().toISOString(),
  scope: 'Temporary unauthenticated browsers; all HTTP(S) page requests fulfilled with synthetic fixtures; no live GISeis records tested.',
  results
}, null, 2) + '\n');
console.log(`PASS: ${results.length} browser(s), ${results.reduce((total, result) => total + result.checks.length, 0)} checks. Artifacts: ${artifactPath}`);
