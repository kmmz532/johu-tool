// Mouse hover is supplementary; native click/tap and keyboard popovers still work.
for(const chip of document.querySelectorAll('.help-chip[popovertarget]')){
 const panel=document.getElementById(chip.getAttribute('popovertarget'));
 if(!panel||typeof panel.showPopover!=='function')continue;
 let hovered=false,showTimer,hideTimer;
 const open=()=>panel.matches(':popover-open');
 const cancel=()=>{clearTimeout(showTimer);clearTimeout(hideTimer);};
 const clearPosition=()=>{panel.classList.remove('hover-help');panel.style.removeProperty('--help-x');panel.style.removeProperty('--help-y');};
 const position=()=>{
  const a=chip.getBoundingClientRect(),b=panel.getBoundingClientRect();
  const x=Math.max(8,Math.min(innerWidth-b.width-8,a.right-b.width));
  const y=a.bottom+b.height+8<=innerHeight?a.bottom+4:Math.max(8,a.top-b.height-4);
  panel.style.setProperty('--help-x',x+'px');panel.style.setProperty('--help-y',y+'px');
 };
 const leave=()=>{cancel();if(hovered)hideTimer=setTimeout(()=>{if(!chip.matches(':hover')&&!panel.matches(':hover')&&hovered&&open())panel.hidePopover();},220);};
 chip.addEventListener('pointerenter',event=>{
  if(event.pointerType!=='mouse'||!matchMedia('(any-hover:hover)').matches)return;
  cancel();if(open())return;
  showTimer=setTimeout(()=>{if(!chip.matches(':hover')||open())return;hovered=true;panel.classList.add('hover-help');panel.showPopover();position();},300);
 });
 chip.addEventListener('pointerleave',leave);
 panel.addEventListener('pointerenter',cancel);
 panel.addEventListener('pointerleave',leave);
 chip.addEventListener('pointerdown',cancel);
 chip.addEventListener('click',event=>{cancel();if(hovered&&open()){event.preventDefault();hovered=false;}});
 panel.addEventListener('toggle',()=>{if(!open()){hovered=false;cancel();clearPosition();}});
}
