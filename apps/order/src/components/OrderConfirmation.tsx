// Namespace import on purpose — see ItemDetailSheet.tsx.
import * as Dialog from "@kobalte/core/dialog";
import { Button } from "@yorozu/ui";
import styles from "./OrderConfirmation.module.css";

/**
 * Shown once an order reaches the kitchen, so the customer knows it went
 * through. 注文内容を見る is the one filled action, placed last — under the
 * thumb that just tapped 注文を確定; メニューに戻る (or dismissing the sheet)
 * just closes it.
 */
export default function OrderConfirmation(props: {
  open: boolean;
  seatName: string;
  onShowOrder: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog.Root
      open={props.open}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <Dialog.Portal>
        <Dialog.Overlay class={styles.overlay} />
        <div class={styles.positioner}>
          <Dialog.Content class={styles.content}>
            <Dialog.Title class={styles.title}>
              ご注文を受け付けました
            </Dialog.Title>
            <p class={styles.seat}>{props.seatName}</p>
            <Dialog.Description class={styles.description}>
              お料理ができ次第、お持ちします。
            </Dialog.Description>
            <div class={styles.actions}>
              <Button
                type="button"
                variant="secondary"
                fullWidth
                class={styles.actionButton}
                onClick={() => props.onClose()}
              >
                メニューに戻る
              </Button>
              <Button
                type="button"
                fullWidth
                class={styles.actionButton}
                onClick={() => {
                  props.onClose();
                  props.onShowOrder();
                }}
              >
                注文内容を見る
              </Button>
            </div>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
