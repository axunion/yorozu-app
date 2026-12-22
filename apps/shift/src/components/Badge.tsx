import type { JSX } from "solid-js";
import styles from "./Badge.module.css";

type Kind =
  | "accepting"
  | "building"
  | "published"
  | "missing"
  | "shortage"
  | "surplus"
  | "met"
  | "warning";

/** A state in one or two words. The words carry it; the colour only helps. */
export default function Badge(props: { kind: Kind; children: JSX.Element }) {
  return (
    <span class={`${styles.badge} ${styles[props.kind]}`}>
      {props.children}
    </span>
  );
}
