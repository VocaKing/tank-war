// Editor does not initialize WebGL or run a battle. Both routes share the game origin.
if (new URLSearchParams(location.search).get('balance') === '1') import('./ui/balanceEditor.js');
else import('./main.js').catch(error => {
  console.error(error);
  if (window.SteelFrontAndroid) {
    const ui = document.getElementById('ui');
    if (ui && !ui.textContent.trim()) {
      const panel = document.createElement('div');
      panel.style.cssText = 'pointer-events:auto;padding:32px;color:white;background:#12181d';
      panel.textContent = 'Unable to initialize Steel Front. Update Android System WebView and restart the app.';
      ui.appendChild(panel);
    }
    window.SteelFrontAndroid.startupFailed();
  }
});
