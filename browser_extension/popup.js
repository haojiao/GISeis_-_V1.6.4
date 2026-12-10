'use strict';

document.getElementById('version').textContent = `V${chrome.runtime.getManifest().version}`;
