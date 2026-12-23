import styles from "./WarningIcon.module.css";

/** The advisory triangle. Decorative: the words beside it say what is up. */
export default function WarningIcon() {
  return (
    <svg class={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
      <path class={styles.triangle} d="M8 1.5 15 14H1z" />
      <path class={styles.mark} d="M7.2 6h1.6v4H7.2zM7.2 11h1.6v1.6H7.2z" />
    </svg>
  );
}
