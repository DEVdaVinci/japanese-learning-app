// Private references attached to a course section. Only confirmed text is persisted.
;(() => {
  'use strict'

  const pageLimit = 120
  const maxLabel = 120
  const maxText = 12000
  const maxImage = 8 * 1024 * 1024
  let current

  function pageId() {
    return typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
      : crypto.getRandomValues(new Uint32Array(4)).join('-')
  }

  function validate(label, text) {
    if (!label.trim() || label.length > maxLabel || /[\r\n\0]/.test(label))
      throw Error('Enter a book and page label on one line, up to 120 characters.')
    if (!text.trim() || text.length > maxText || text.includes('\0'))
      throw Error('Enter page text up to 12,000 characters. Split longer passages across pages.')
  }

  function open({data, unit, title, save, refresh}) {
    if (current?.open) {
      current.focus()
      return current
    }
    if (!data?.course || !/^[A-Za-z0-9_-]{1,80}\/\d{1,6}$/.test(unit) || typeof save !== 'function')
      throw Error('Open a course section before adding a page.')
    current?.onclose()
    const dialog = document.createElement('dialog')
    current = dialog
    dialog.className = 'textbook-dialog'
    dialog.setAttribute('aria-labelledby','textbook-heading')
    dialog.innerHTML = `
      <div class="textbook-top">
        <div><small>Private reference</small><h2 id="textbook-heading">Textbook pages</h2></div>
        <button type="button" data-book="close" class="secondary" autofocus>Close</button>
      </div>
      <p class="textbook-section"></p>
      <p>Use material you have permission to keep. Only the label and text you save stay in this profile
        and its private backups. Grading, research summaries and progress handoff exclude these pages.</p>
      <div class="textbook-pages" role="group" aria-label="Saved pages in this section"></div>
      <button type="button" class="secondary" data-book="new">Add another page</button>
      <div class="textbook-fields">
        <label>Book, edition and page
          <input name="label" type="text" autocomplete="off" placeholder="Book title · edition · p. 24">
        </label>
        <div class="textbook-photo">
          <label>Preview a local JPG or PNG
            <input type="file" accept="image/jpeg,image/png">
          </label>
          <small>Up to 8 MiB. Images are temporary and discarded on save or close.</small>
          <img class="textbook-image" alt="Selected page for comparison" hidden>
          <button type="button" class="secondary" data-book="clear-image" hidden>Remove preview</button>
          <button type="button" class="secondary" data-book="ocr">Read Japanese from photo</button>
          <small class="textbook-recognition"></small>
        </div>
        <label class="textbook-copy">Page text
          <textarea name="text" lang="ja" rows="9" autocomplete="off" spellcheck="false"
            placeholder="Paste or type the passage here. Check the wording and line breaks before saving."></textarea>
        </label>
      </div>
      <p class="textbook-error bad" role="alert"></p>
      <p class="textbook-status" role="status"></p>
      <div class="textbook-actions">
        <button type="button" class="primary" data-book="save">Save page</button>
        <button type="button" class="secondary" data-book="delete">Delete page</button>
      </div>`

    const find = selector => dialog.querySelector(selector)
    const action = name => find('[data-book="' + name + '"]')
    const label = find('[name=label]'), text = find('[name=text]')
    const file = find('input[type=file]'), image = find('img')
    const status = find('[role=status]'), error = find('[role=alert]')
    const photos = window.StudyPhotoBridge
    const pages = () => data.course.bookPages || []
    const section = () => pages().filter(page => page.unit === unit)
    let original, preview, busy = false
    find('.textbook-section').textContent = title || unit
    action('ocr').disabled = !photos?.available
    find('.textbook-recognition').textContent = photos?.available
      ? 'Recognition opens a separate picker. For the page in the preview, choose the same image again. Check the text added below before saving.'
      : 'Japanese photo recognition requires the Android OCR build. You can paste or type text here.'

    function clearImage() {
      if (preview) URL.revokeObjectURL(preview)
      preview = null
      file.value = ''
      image.hidden = true
      image.removeAttribute('src')
      action('clear-image').hidden = true
    }
    function cancelPhoto() {
      photos?.cancel(dialog)
      status.textContent = ''
    }
    function changed() {
      return text.value !== original.text || label.value !== original.label
    }
    function discard() {
      return !busy && (!changed() || confirm('Discard unsaved changes to this page?'))
    }
    function unload(event) {
      if (busy || changed()) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    function close() {
      if (!discard()) return
      dialog.close()
      cleanup()
    }
    function cleanup() {
      if (current !== dialog) return
      cancelPhoto()
      clearImage()
      window.removeEventListener('beforeunload',unload)
      dialog.remove()
      current = null
    }
    dialog.oncancel = event => { event.preventDefault(); close() }
    dialog.onclose = cleanup
    action('close').onclick = close
    function edit() {
      cancelPhoto()
      error.textContent = ''
      status.textContent = changed() ? 'Unsaved changes. Choose Save page to keep them.' : ''
    }
    label.oninput = text.oninput = edit
    function show(page, message) {
      cancelPhoto()
      clearImage()
      original = page ? {...page} : {label:'',text:''}
      label.value = original.label
      text.value = original.text
      action('delete').hidden = !page
      const list = find('.textbook-pages')
      list.replaceChildren()
      for (const entry of section()) {
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.pageId = entry.id
        button.textContent = entry.label
        button.setAttribute('aria-pressed', String(page?.id === entry.id))
        button.onclick = () => {
          if (entry.id !== original.id && discard()) show(entry)
        }
        list.append(button)
      }
      action('new').hidden = !list.childElementCount
      error.textContent = ''
      status.textContent = message || (page ? 'Editing the selected page.' : '')
    }
    action('new').onclick = () => {
      if (!discard()) return
      show()
      label.focus()
    }
    action('clear-image').onclick = clearImage
    file.onchange = () => {
      const selected = file.files[0]
      if (!selected) return
      cancelPhoto()
      error.textContent = ''
      clearImage()
      if (!['image/jpeg','image/png'].includes(selected.type) || !selected.size || selected.size > maxImage) {
        error.textContent = 'Choose a nonempty JPG or PNG up to 8 MiB.'
        return
      }
      preview = URL.createObjectURL(selected)
      image.src = preview
      image.hidden = false
      action('clear-image').hidden = false
    }
    image.onerror = () => {
      if (!preview) return
      clearImage()
      error.textContent = 'Unable to preview this image. Choose a readable JPG or PNG.'
    }
    action('ocr').onclick = () => {
      error.textContent = ''
      status.textContent = 'Waiting for the photo…'
      try {
        photos.request(dialog, (recognized, problem) => {
          if (!dialog.open || current !== dialog) return
          status.textContent = ''
          if (problem || typeof recognized !== 'string' || !recognized.trim()) {
            error.textContent = String(problem || 'No text recognized. Try a clearer photo or type the text.')
            return
          }
          const combined = text.value ? text.value + '\n' + recognized : recognized
          if (combined.length > maxText) {
            error.textContent = 'Recognized text would exceed 12,000 characters. Choose a smaller section.'
            return
          }
          text.value = combined
          status.textContent = 'Check the recognized Japanese and correct any mistakes before saving.'
          text.focus()
        })
      } catch (e) {
        status.textContent = ''
        error.textContent = e.message
      }
    }

    async function commit(remove) {
      if (busy) return
      const previous = data.course.bookPages
      const all = pages()
      const selected = all.find(row => row.id === original.id)
      if (original.id && (selected?.unit !== unit || selected.label !== original.label || selected.text !== original.text)) {
        error.textContent = 'This page changed. Copy your edits, then close and reopen the section.'
        return
      }
      let next, page
      if (remove) {
        if (!selected || !confirm('Delete “' + selected.label + '” and discard any unsaved changes?')) return
        next = all.filter(row => row !== selected)
      } else {
        try { validate(label.value,text.value) }
        catch (e) { error.textContent = e.message; return }
        if (!selected && all.length >= pageLimit) {
          error.textContent = 'This profile already has 120 pages. Remove a page before adding another.'
          return
        }
        const name = label.value.trim()
        if (section().some(row => row !== selected && row.label.trim() === name)) {
          error.textContent = 'Use a different label or select the existing page to edit it.'
          return
        }
        const id = selected?.id || pageId()
        page = {id,unit,label:name,text:text.value}
        next = selected ? all.map(row => row === selected ? page : row) : [...all,page]
      }
      cancelPhoto()
      busy = true
      for (const control of dialog.querySelectorAll('button,input,textarea')) control.disabled = true
      status.textContent = 'Saving…'
      error.textContent = ''
      data.course.bookPages = next
      try { await save() }
      catch (e) {
        if (data.course.bookPages === next) {
          if (previous === undefined) delete data.course.bookPages
          else data.course.bookPages = previous
        }
        status.textContent = ''
        error.textContent = e?.message || 'Could not save. Copy your changes and check device storage.'
        return
      } finally {
        busy = false
        for (const control of dialog.querySelectorAll('button,input,textarea')) control.disabled = false
        action('ocr').disabled = !photos?.available
      }
      show(page || section()[0], remove ? 'Page deleted.' : 'Page saved locally.')
      refresh?.()
    }
    action('save').onclick = () => commit(false)
    action('delete').onclick = () => commit(true)
    show(section()[0])
    document.body.append(dialog)
    dialog.showModal()
    window.addEventListener('beforeunload',unload)
    return dialog
  }

  window.Textbook = {open}
})()
