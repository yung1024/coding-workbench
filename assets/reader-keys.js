/* Physical key positions work with both Windows Alt and macOS Option. */
(() => {
  'use strict';
  let lastWheel=-Infinity;
  function action(event) {
    if(event.defaultPrevented || event.isComposing || !event.altKey || event.ctrlKey || event.metaKey || event.getModifierState?.('AltGraph'))return null;
    const target=event.target;
    if(target?.isContentEditable || target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]'))return null;
    if(event.type==='wheel'){
      if(event.shiftKey || !Number.isFinite(event.deltaY) || !event.deltaY || Math.abs(event.deltaY)<=Math.abs(event.deltaX||0))return null;
      return event.deltaY<0?'in':'out';
    }
    if(event.shiftKey && event.code!=='Equal')return null;
    return {Equal:'in',NumpadAdd:'in',Minus:'out',NumpadSubtract:'out',Digit0:'fit',Numpad0:'fit'}[event.code] || null;
  }
  function wheel(event,zoom){
    const direction=action(event);if(!direction)return;
    event.preventDefault();
    if(event.timeStamp-lastWheel<120)return;
    lastWheel=event.timeStamp;zoom(direction);
  }
  window.BC_READER_KEYS={action,wheel};
})();
