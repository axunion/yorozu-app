import styles from "./AvailabilitySwitch.module.css";

/**
 * One-click 販売中/売り切れ toggle for a menu item. The text beside the
 * switch states the current value, so it never relies on colour alone; the
 * accessible name stays fixed while aria-checked carries the state.
 */
export default function AvailabilitySwitch(props: {
  itemId: string;
  itemName: string;
  available: boolean;
  onToggle: () => void;
}) {
  return (
    <span class={styles.field}>
      <button
        type="button"
        role="switch"
        aria-checked={props.available}
        aria-label={`販売状況 ${props.itemName}`}
        data-item-id={props.itemId}
        class={styles.switch}
        onClick={() => props.onToggle()}
      >
        <span class={styles.track}>
          <span class={styles.thumb} />
        </span>
      </button>
      <span class={props.available ? styles.labelOn : styles.labelOff}>
        {props.available ? "販売中" : "売り切れ"}
      </span>
    </span>
  );
}
