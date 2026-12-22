import { formatWorkDate, weekdayOf } from "../lib/format";
import styles from "./WorkDate.module.css";

/**
 * "9/5(土)" with only the weekday initial coloured on a weekend. The initial
 * itself is what tells the day apart; the colour is an aid.
 */
export default function WorkDate(props: { date: string }) {
  const text = () => formatWorkDate(props.date);
  const tone = () => {
    const weekday = weekdayOf(props.date);
    if (weekday === 6) return styles.saturday;
    return weekday === 0 ? styles.sunday : undefined;
  };
  return (
    <span class={styles.date}>
      {text().slice(0, -2)}
      <span class={tone()}>{text().slice(-2, -1)}</span>)
    </span>
  );
}
