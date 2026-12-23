import { For, Show } from "solid-js";
import Badge from "./Badge";
import styles from "./NonSubmitters.module.css";
import Panel from "./Panel";

/** Who the manager still has to ask. v1 sends no reminders. */
export default function NonSubmitters(props: {
  names: string[];
  collecting: boolean;
}) {
  return (
    <Panel title={`希望を出していないスタッフ（${props.names.length}名）`}>
      <Show
        when={props.names.length > 0}
        fallback={<p class={styles.note}>全員が提出済みです。</p>}
      >
        <ul class={styles.list}>
          <For each={props.names}>
            {(name) => (
              <li class={styles.item}>
                <span class={styles.name}>{name}</span>
                <Badge kind="missing">未提出</Badge>
              </li>
            )}
          </For>
        </ul>
        <Show when={!props.collecting}>
          <p class={styles.note}>
            受付は締め切り済みです。勤務できる日は本人に直接確認してください。
          </p>
        </Show>
      </Show>
    </Panel>
  );
}
