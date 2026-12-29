import React from "react";
import { PARTS } from "./scene.js";

export default function SampleList({
  samples,
  selectedId,
  personal,
  isPlaying,
  onSelect,
  onToggle,
  onDelete,
}) {
  return samples.map((sample) => (
    <div
      key={sample.id}
      className={sample.id === selectedId ? "sample active" : "sample"}
    >
      <button
        type="button"
        aria-label={"Включить или выключить " + sample.label}
        aria-pressed={isPlaying(sample.id)}
        onClick={() => onToggle(sample)}
      >
        {isPlaying(sample.id) ? "■" : "▷"}
      </button>
      <button type="button" className="name" onClick={() => onSelect(sample)}>
        {sample.label}
        <small>
          {PARTS[sample.part]} · {Math.round(sample.duration || 0)} с
        </small>
      </button>
      {personal && (
        <button
          type="button"
          aria-label={"Удалить " + sample.label}
          onClick={() => onDelete(sample)}
        >
          ×
        </button>
      )}
    </div>
  ));
}
