// WebGL2-capable Safari releases and embedded browsers do not all provide
// HTMLDialogElement. Native implementations remain unchanged.
export function ensureDialog(dialog) {
  if (typeof dialog.showModal==='function' && typeof dialog.close==='function') return dialog
  const backdrop=document.createElement('div')
  backdrop.className='compat-dialog-backdrop'
  backdrop.hidden=true
  backdrop.setAttribute('aria-hidden','true')
  dialog.before(backdrop)
  dialog.classList.add('compat-dialog')
  dialog.setAttribute('role','dialog')
  dialog.setAttribute('aria-modal','true')
  if (!('open' in dialog)) Object.defineProperty(dialog,'open',{
    get:()=>dialog.hasAttribute('open'),
  })
  let prior, submitter
  function focusables() {
    return Array.from(dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]'))
      .filter(e=>!e.disabled && e.tabIndex>=0 && e.getClientRects().length)
  }
  function first() {
    const target=dialog.querySelector('[autofocus]') ?? focusables()[0]
    target?.focus({preventScroll:true})
  }
  function key(event) {
    if (!dialog.open) return
    if (event.key==='Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      dialog.close()
    } else if (event.key==='Tab') {
      const options=focusables()
      const i=options.indexOf(document.activeElement)
      if (i<0 || (event.shiftKey ? i===0 : i===options.length-1)) {
        event.preventDefault()
        options[event.shiftKey ? options.length-1 : 0]?.focus()
      }
    }
  }
  function focus(event) {
    if (dialog.open && !dialog.contains(event.target)) first()
  }
  dialog.showModal=()=>{
    if (dialog.open) return
    prior=document.activeElement
    submitter=undefined
    dialog.returnValue=''
    backdrop.hidden=false
    dialog.setAttribute('open','')
    document.addEventListener('keydown',key,true)
    document.addEventListener('focusin',focus,true)
    first()
  }
  dialog.close=(value='')=>{
    if (!dialog.open) return
    dialog.returnValue=value
    dialog.removeAttribute('open')
    backdrop.hidden=true
    document.removeEventListener('keydown',key,true)
    document.removeEventListener('focusin',focus,true)
    prior?.focus({preventScroll:true})
    dialog.dispatchEvent(new Event('close'))
  }
  dialog.addEventListener('click',event=>{
    const button=event.target.closest?.('button')
    if (button?.type==='submit') submitter=button
  })
  dialog.addEventListener('submit',event=>{
    event.preventDefault()
    const value=(event.submitter ?? submitter)?.value ?? ''
    dialog.close(value)
  })
  backdrop.addEventListener('click',()=>{
    if (dialog.id==='manual') dialog.close()
  })
  return dialog
}
