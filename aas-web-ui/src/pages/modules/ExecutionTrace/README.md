# Execution Trace

What the executors (the BT_Controller, later AAS-MAS) did to each unit and why, from their records in InfluxDB's bucket
`execution` (aas-model's execution-model.md 17.10; the plan's 4.15, D48), against the scheduler's plan where it wrote one
(`exec_solve`, `exec_planned`). Also a section of the Production module, under Analyze (`/modules/production/trace`).

- **Units**: a task's steps in order, each with its planned span behind it (start delay, overrun against the assumed
  duration, the reason the scheduler gave for its start; planned steps not run listed), each split into its call cycle's phases (device, waiting for a condition, awaiting an
  observed effect, controller), its checks as markers; a step's checks with the query and, for a wait or a false check,
  the evidence: what the store held of the check's subjects, with the writer and source of each value. A wait for a
  resource held by another task names that task and links to its trace.
- **Batch**: KPIs after ISO 22400-2 (with schedule adherence, makespan against plan and the solve), where the time went (a loss waterfall from the units' time down by each cause, coloured by its 6M bone by a fixed rule, to the devices' work), its Pareto
  with the incidents, resource occupancy (use and waits), and per step and per resource figures.

The data comes from `server/trace` (port 3003, behind nginx at `/api/trace/`), which queries InfluxDB with fixed Flux
and keeps the token server-side: `TRACE_INFLUX_URL`, `TRACE_INFLUX_ORG`, `TRACE_INFLUX_BUCKET` (default `execution`) and
`TRACE_INFLUX_TOKEN`, each falling back to the Configurator's `CONFIGURATOR_INFLUX_*`. A task's view also reads the DMP's
call log (`operation_<skill>` in `TRACE_DMP_BUCKET`, by default the Configurator's bucket) and puts each row on the
`invoke` it answers: every call of a task sends the task's IRI as its Session (D50), so the two join on it. In development, run
`pnpm bff:build && node dist-bff/trace/server.js` beside `pnpm dev` (vite proxies `/api/trace`, or `TRACE_SERVER_URL`).
