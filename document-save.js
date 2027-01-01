// Android WebView cannot hand a renderer's blob URL to the system download app.
;(() => {
  'use strict'
  const bridge = window.StudyDocuments
  if (!bridge || window !== window.top || location.origin !== 'https://kotoba.invalid') return

  // Only keep live, exportable blobs created by this page. Never fetch a link.
  const blobs = new Map()
  const create = URL.createObjectURL.bind(URL)
  const revoke = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = blob => {
    const url = create(blob)
    if (blob instanceof Blob && ['application/json','application/octet-stream'].includes(blob.type))
      blobs.set(url, blob)
    return url
  }
  URL.revokeObjectURL = url => {
    blobs.delete(url)
    revoke(url)
  }

  const messages = {
    saved:'File saved.',
    cancelled:'Save cancelled.',
    unavailable:'Cannot open the file picker. Check the file size and try again.',
    failed:'Save failed. Discard any incomplete file and try again.'
  }
  let active
  function announce(link, message) {
    const parent = link.parentElement
    if (!parent) return
    let note = parent.querySelector('[data-save-status]')
    if (!note) {
      note = document.createElement('p')
      note.dataset.saveStatus = ''
      note.setAttribute('role', 'status')
      link.after(note)
    }
    note.textContent = message
    return note
  }

  // Each acknowledgement requests at most one block. Never materialize the
  // whole archive as a data URL or send it in a single bridge call.
  window.studyDocumentResult = async (id, status) => {
    const job = active
    if (!job || id !== job.id) return
    if (status !== 'next') {
      active = null
      job.note.textContent = messages[status] || messages.failed
      return
    }
    try {
      const start = job.offset
      const bytes = new Uint8Array(await job.blob.slice(start, start + 128 * 1024).arrayBuffer())
      if (job !== active) return
      let text = ''
      for (let i = 0; i < bytes.length; i += 8192)
        text += String.fromCharCode(...bytes.subarray(i, i + 8192))
      job.offset += bytes.length
      bridge.append(id, start, btoa(text))
    } catch {
      bridge.abort(id)
    }
  }

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[download]')
    if (!link) return
    event.preventDefault()
    // The research preview creates its link inside the learner's button click.
    if (!event.isTrusted && !navigator.userActivation?.isActive) return
    if (active) return announce(link, 'Finish saving the current file first.')
    const blob = blobs.get(link.href)
    if (!blob || !blob.size) return announce(link, 'Prepare a new copy and try again.')
    const nonce = crypto.getRandomValues(new Uint8Array(16))
    const id = Array.from(nonce, b => b.toString(16).padStart(2, '0')).join('')
    const note = announce(link, 'Choose a private location to save the file.')
    active = {note, blob, id, offset:0}
    try {
      bridge.begin(id, link.download, blob.type, blob.size)
    } catch {
      window.studyDocumentResult(id, 'unavailable')
    }
  }, true)
  window.addEventListener('pagehide', () => {
    if (active) bridge.abort(active.id)
    active = null
  })
})()
