import React from "react";
// Original Cyrillic lettering, drawn on a continuous 36-unit grid.
// The slanted terminals and rounded bowls repeat the architectural arch.
const glyphs=[
  [0,"M4 33V5H24V33"],
  [29,"M4 33V5H15Q25 5 25 15Q25 25 15 25H4"],
  [57,"M14.5 4Q26 4 26 19Q26 34 14.5 34Q3 34 3 19Q3 4 14.5 4Z"],
  [86,"M4 33V5M23 5L4 22M12 16L26 33"],
  [114,"M26 8Q21 4 14 4Q3 4 3 19Q3 34 14 34Q21 34 26 29"],
  [143,"M24 5H4V33H24M4 18H20"],
  [169,"M4 33V5L17 23L30 5V33"],
  [203,"M4 5V33L25 5V33"],
  [232,"M4 33V5M23 5L4 22M12 16L26 33"],
  [260,"M3 33L14 5H17L29 33M9 23H23"],
];
export default function Wordmark(){
  return <svg viewBox="0 0 293 39" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Проксемика">
    <g stroke="currentColor" strokeWidth="6.3" strokeLinecap="round" strokeLinejoin="round">
      {glyphs.map(([x,d],i)=><path key={i} transform={`translate(${x} 0)`} d={d}/>)}
    </g>
  </svg>;
}
