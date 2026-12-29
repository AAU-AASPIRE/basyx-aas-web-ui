# Orders

Place a production order for a product type and follow it while it runs, through the order manager (aaspire-tools
`modorder`, plan D56). The manager keeps each order in its Order AAS (aas-model's `Order`: OrderInformation, OrderStatus
and, once scheduled, its ControlRecipe with a task per unit), plans the order's Process AAS from the product's Bill of
Process (pddl-planner, PR2) and gives it to the controller the order names (bt-controller or the agents).

- **New order** (a page of its own under Configure; its product or layout can be given in the address, `?product=` and `?configuration=`): a product type AAS (those on the manager's AAS server), the quantity, which units are sampled (every
  unit, every n-th, or a share), and optionally a due date, a priority, how many units run at once, and its goal (done
when every unit ended or when as many were delivered as ordered, the rejects allowed, what the scheduler minimizes). An order names no
  nests: the modules own theirs (D57).
  The page says whether the product's process is there already for the modules the layout has (plan D95) or will be planned. The
  controller is the BT controller or the agents (plan D96; offered where the order manager was started with them). An order is released
  only while its controller is in charge of the line. The agents make every unit alike, and their orders are not queued: they change no line over.
- **Orders** (under Operate): on the left the orders, on the right the chosen one with the commands its state allows, and the queue. Each order's state (Created → Planning → Checked → Scheduled → Released → Running → Finished; Refused,
  Aborted, Held; Interrupted: nothing of it runs and units are still to be made), its progress (delivered and rejected once the manager reads the state store), whether it fulfilled
  its goal and in time, and the commands its state allows: release a checked order, hold, unhold, abort.
- **Recovery of the line** (plan D88): something failed, and the whole line is put right at once. *Recover the line* begins no more
  units of an order that runs; those on the line may end, or are stopped too. Then the page asks where each unit that did not end
  is now, and what is not as an order finds it: a person looks at the line and says so, for the store may be wrong after a fault.
  From that the manager plans everything, part by part (each unit off the line, the modules and shuttles as an order starts with
  them); the steps show, and nothing moves until they are approved, all parts at once. Where the line turns out not to be as
  expected it is planned and asked again. What they are on cannot move: the units are removed where they stand, which is planned
  only with the table stopped. After it an interrupted order makes the units that are still to be made; *Make the other n* does so
  without a recovery.
- **Processes orders share** (under Process AASs) and **Saved layouts** (under Production line): which process each product has and which
  orders ran it, *Plan again* to have the next order planned anew; the line configurations, to order on one.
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
  way when the run was stopped or aborted ("Halted with the run"), which stays where it is. A recovery of the line closes those it puts
  right, of every order. One that no longer applies a person closes without one, with a reason.

The page calls the manager's HTTP API at `/api/order-manager/`: nginx proxies it to `ORDER_MANAGER_URL` (the manager's
origin, e.g. `http://modorder:8096`; unset, the location answers 404), and in development vite proxies it to
`ORDER_MANAGER_URL` or `http://localhost:8096`. Run the manager with
`python -m modorder serve --basyx <AAS server> --controller <bt-controller> --store <state store>` (aaspire-tools).
