import React, { useEffect, useRef, useState } from "react";

export default function Choice({id, label, value, options, onChange, hint}) {
  const box = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const current = options.findIndex(([key]) => key === value);
  const focusItem = index => box.current.querySelectorAll('[role="menuitemradio"]')[index]?.focus();
  function close() {
    setOpen(false);
    trigger.current.focus();
  }
  useEffect(() => {
    if (!open) return;
    focusItem(current);
    const outside = e => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, current]);

  function navigate(e) {
    if (e.key === "Escape" && open) { e.preventDefault(); close(); return; }
    if (!["ArrowDown","ArrowUp","Home","End"].includes(e.key)) return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const count = options.length;
    const i = Number(e.target.dataset.index);
    focusItem(e.key === "Home" ? 0 : e.key === "End" ? count-1 :
      (i + (e.key === "ArrowDown" ? 1 : -1) + count) % count);
  }

  return <div className="choice" ref={box} onKeyDown={navigate}
    onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)}}>
    <button type="button" ref={trigger} id={id} aria-label={label + ", " + options[current]?.[1]}
      aria-haspopup="menu" aria-controls={id+"-menu"} aria-expanded={open}
      aria-describedby={hint ? "themeHint" : undefined} onClick={()=>setOpen(!open)}>
      {options[current]?.[1]}<span aria-hidden="true"/>
    </button>
    {open && <div role="menu" id={id+"-menu"} aria-label={label}>
      {options.map(([key,text],i)=><button type="button" key={key} role="menuitemradio"
        tabIndex={-1} data-index={i} data-value={key} aria-checked={key===value}
        onClick={()=>{close(); if(key!==value) onChange(key)}}>{text}</button>)}
    </div>}
  </div>;
}
