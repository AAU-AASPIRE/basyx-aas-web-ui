# Execution Trace

What the executors (the BT_Controller, later AAS-MAS) did to each unit and why, from their records in InfluxDB's bucket
`execution` (aas-model's execution-model.md 17.10; the plan's 4.15, D48). Execution data only: plan against actual
follows once the scheduler writes `exec_planned`.

- **Units**: a task's steps in order, each split into its call cycle's phases (device, waiting for a condition, awaiting an
  observed effect, controller), its checks as markers; a step's checks with the query and, for a wait or a false check,
  the evidence: what the store held of the check's subjects, with the writer and source of each value. A wait for a
  resource held by another task names that task and links to its trace.
- **Batch**: KPIs after ISO 22400-2, the fishbone of the lost time (each cause on its bone by a fixed rule), its Pareto
  with the incidents, resource occupancy (use and waits), and per step and per resource figures.

The data comes from `server/trace` (port 3003, behind nginx at `/api/trace/`), which queries InfluxDB with fixed Flux
and keeps the token server-side: `TRACE_INFLUX_URL`, `TRACE_INFLUX_ORG`, `TRACE_INFLUX_BUCKET` (default `execution`) and
`TRACE_INFLUX_TOKEN`, each falling back to the Configurator's `CONFIGURATOR_INFLUX_*`. A task's view also reads the DMP's
call log (`operation_<skill>` in `TRACE_DMP_BUCKET`, by default the Configurator's bucket) and puts each row on the
`invoke` it answers: every call of a task sends the task's IRI as its Session (D50), so the two join on it. In development, run
`pnpm bff:build && node dist-bff/trace/server.js` beside `pnpm dev` (vite proxies `/api/trace`, or `TRACE_SERVER_URL`).
