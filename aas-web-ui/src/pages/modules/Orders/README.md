# Orders

Place a production order for a product type and follow it while it runs, through the order manager (aaspire-tools
`modorder`, plan D56). The manager keeps each order in its Order AAS (aas-model's `Order`: OrderInformation, OrderStatus
and, once scheduled, its ControlRecipe with a task per unit), plans the order's Process AAS from the product's Bill of
Process (pddl-planner, PR2) and runs it on the backend (bt-controller).

- **New order**: a product type AAS (those on the manager's AAS server), the quantity, which units are sampled (every
  unit, every n-th, or a share), and optionally a due date, a priority, how many units run at once, and its goal (done
when every unit ended or when as many were delivered as ordered, the rejects allowed, what the scheduler minimizes). An order names no
  nests: the modules own theirs (D57).
- **Orders**: each order's state (Created → Planning → Checked → Scheduled → Released → Running → Finished; Refused,
  Aborted, Held), its progress (delivered and rejected once the manager reads the state store), whether it fulfilled
  its goal and in time, and the commands its state allows: release a checked order, hold, unhold, abort.
- **An order**: why it was refused, what the checks warned of, its history, the Process AAS planned for it, and its
  units, its control recipe (index, sampled, status: Released, Running, Delivered, Rejected, Failed; the task).

- **Queue** (plan D85): *Queue* puts a checked order in it; the queue runs once a person starts it, one order after the other. What
  each order needs before it is planned ahead from what the orders before it are expected to leave (the table: what each module
  holds before and after), and shown as the steps an operator will be asked for. They are approved here, ahead or when the order's
  turn comes; approval holds as long as nothing beyond those steps is needed by then. The order starts by itself once the
  changeover is done. The queue stops, and says why, where a person has to look: an order aborted or with an open deviation, a
  changeover not finished.
- **Line configuration**: which module stands at which place, made with *Keep as a line configuration* on the simulation page. An
  order that asks for one is made on it; one that asks for none on the line as the order before it leaves it.
- **Deviations** (D66): each task of the order that failed, what failed and what it leaves in question; and each unit under
  way when the run was stopped or aborted ("Halted with the run"), which stays where it is. *Plan recovery* has
  the manager plan how to put it right from the line as it stands (the shuttle to the service point, the unit taken off by
  an operator, the shuttle back in production); the steps show, and nothing moves until they are approved. A shuttle that
  cannot move: the unit is removed in place, which is planned only with the table stopped. With nothing left to put right,
  approving closes it. One recovery at a time, and none while an order runs.

The page calls the manager's HTTP API at `/api/order-manager/`: nginx proxies it to `ORDER_MANAGER_URL` (the manager's
origin, e.g. `http://modorder:8096`; unset, the location answers 404), and in development vite proxies it to
`ORDER_MANAGER_URL` or `http://localhost:8096`. Run the manager with
`python -m modorder serve --basyx <AAS server> --controller <bt-controller> --store <state store>` (aaspire-tools).
