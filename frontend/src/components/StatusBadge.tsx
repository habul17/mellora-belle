import { badgeClass } from "../lib/styles"
import { statusLabel, toneFor } from "../lib/orders"
import type { OrderView } from "../lib/orders"

function StatusBadge({ order }: { order: OrderView }) {
    return (
        <span className={`${badgeClass} ${toneFor(order)}`}>
            {statusLabel(order)}
        </span>
    );
}

export default StatusBadge
