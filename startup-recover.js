// Also allow a deliberate recovery launch before the app reads any profile fields.
;(() => {
  'use strict'
  const requested = () => location.hash === '#recover'
  function open(db, error) {
    const app = document.getElementById('app')
    app.innerHTML = `<main class="focus" id="startup-recovery">
      <h1>Profile recovery</h1>
      <p role="alert"></p>
      <p>Saving is paused. Keep a private copy of your data before restoring a trusted backup.</p>
      <div class="actions"><button class="primary">Open recovery</button>
        <button class="secondary">Retry startup</button></div>
    </main>`
    app.querySelector('[role=alert]').textContent = error ? 'Your study profile could not open.' : 'Recovery mode'
    const [transfer, retry] = app.querySelectorAll('button')
    transfer.onclick = () => Recovery.openStartup(db)
    retry.onclick = () => {
      if (requested()) history.replaceState(null, '', location.href.split('#')[0])
      location.reload()
    }
    return Recovery.openStartup(db)
  }
  window.StartupRecovery = Object.freeze({requested, open})
})()
