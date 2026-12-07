import { useEffect, useRef, useState } from "react";

/**
 * デモの進み具合（何番目の場面か）を時間で進める。
 * durations[i] は i 番目の場面を見せる長さ（ミリ秒）。最後の場面が終わると onDone を呼ぶ。
 * playing が false の間は止まる。still（動きを減らす設定）のときは最後の場面のまま動かさない。
 */
export function useDemoPhase(
  durations: number[],
  { playing, still, onDone }: { playing: boolean; still: boolean; onDone: () => void },
) {
  const last = durations.length - 1;
  const [phase, setPhase] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (still || !playing) return;
    const timer = setTimeout(() => {
      if (phase < last) setPhase(phase + 1);
      else onDoneRef.current();
    }, durations[phase]);
    return () => clearTimeout(timer);
    // durations は場面ごとに固定の配列なので、長さだけを見る
  }, [phase, playing, still, last]);

  return still ? last : phase;
}

/** 文字を 1 文字ずつ出す。active でないときは空、still のときは最初から全部出す */
export function useTyped(text: string, active: boolean, still: boolean, totalMs: number) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!active || still) {
      setCount(0);
      return;
    }
    const chars = Array.from(text).length;
    const step = Math.max(16, totalMs / chars);
    let shown = 0;
    const timer = setInterval(() => {
      shown += 1;
      setCount(shown);
      if (shown >= chars) clearInterval(timer);
    }, step);
    return () => clearInterval(timer);
  }, [text, active, still, totalMs]);
  if (still) return text;
  return active ? Array.from(text).slice(0, count).join("") : "";
}
