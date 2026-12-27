export function createLookControls({key='simulation.look.v1',onChange}){
  const settings=document.getElementById('lookSettings')
  settings.innerHTML=`
    <div class="look-row">
      <label for="sensitivity">Look sensitivity</label>
      <output id="lookValue" for="sensitivity" aria-hidden="true"></output>
    </div>
    <input type="range" id="sensitivity" min="0.4" max="2" step="0.1" value="1">
    <label class="look-row" for="invertY">Invert Y
      <input type="checkbox" id="invertY">
    </label>`
  const slider=document.getElementById('sensitivity')
  const value=document.getElementById('lookValue')
  const invert=document.getElementById('invertY')
  const hint=document.createElement('div')
  hint.id='lookHint'
  hint.hidden=true
  hint.setAttribute('aria-hidden','true')
  hint.innerHTML=`<svg viewBox="0 0 36 16">
    <path d="M6 4 2 8l4 4M30 4l4 4-4 4"/>
    <circle cx="18" cy="8" r="5"/>
  </svg>Drag to look`
  document.getElementById('game').append(hint)

  let saved
  try{saved=JSON.parse(localStorage.getItem(key))}catch{/* Storage may be disabled. */}
  if(Number.isFinite(saved?.sensitivity)&&saved.sensitivity>=0.4&&saved.sensitivity<=2){
    slider.value=String(saved.sensitivity)
  }
  invert.checked=saved?.invertY===true
  let learned=saved?.learned===true
  function save(){
    try{
      localStorage.setItem(key,JSON.stringify({
        sensitivity:Number(slider.value),invertY:invert.checked,learned
      }))
    }catch{/* Keep the current session's settings. */}
  }
  function apply(){
    const sensitivity=Number(slider.value)
    const percent=Math.round(sensitivity*100)+'%'
    value.textContent=percent
    slider.setAttribute('aria-valuetext',percent)
    onChange({sensitivity,invertY:invert.checked})
  }
  apply()
  slider.addEventListener('input',apply)
  slider.addEventListener('change',save)
  invert.addEventListener('change',()=>{apply();save()})

  let shown=false,timer
  function dismissHint(){
    clearTimeout(timer)
    hint.hidden=true
  }
  function revealHint(){
    dismissHint()
    hint.hidden=false
    // A return can happen while the walking hint is still visible. Replay
    // the swipe icon as well as restarting the four-second cue timer.
    for (const animation of hint.getAnimations?.({subtree:true}) ?? []) {
      animation.cancel()
      animation.play()
    }
    timer=setTimeout(dismissHint,4800)
  }
  function showHint(){
    if(shown||learned||!matchMedia('(pointer: coarse)').matches)return
    shown=true
    revealHint()
  }
  // Explicit returns to the sleeping desktop are contextual guidance, not
  // first-time onboarding. Replay even after the visitor learned to drag.
  function replayHint(){
    revealHint()
  }
  function onTouchLook(){
    dismissHint()
    if(learned)return
    learned=true
    save()
  }
  return {showHint,replayHint,dismissHint,onTouchLook}
}
