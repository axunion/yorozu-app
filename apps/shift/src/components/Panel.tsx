import { createUniqueId, type JSX, Show } from "solid-js";
import styles from "./Panel.module.css";

/**
 * A titled block of the builder: a heading strip over dense content. Named
 * by its heading, so each pane is a landmark of its own.
 */
export default function Panel(props: {
  title: string;
  aside?: JSX.Element;
  children: JSX.Element;
}) {
  const id = createUniqueId();
  return (
    <section class={styles.panel} aria-labelledby={id}>
      <div class={styles.head}>
        <h2 id={id} class={styles.title}>
          {props.title}
        </h2>
        <Show when={props.aside}>
          <span class={styles.aside}>{props.aside}</span>
        </Show>
      </div>
      <div class={styles.body}>{props.children}</div>
    </section>
  );
}
