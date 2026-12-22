# Operator

What the line asks of a person, and their answers (plan D63). An operator is a resource with an AAS (aas-model's
`Operator`, one per person under a pseudonymous id), and the work list is the device behind its REST interface.

- **You are**: the operator whose tasks show; every operator whose AAS is connected (the DMP reads their state) is listed.
- **Takes tasks**: whether they are `Available`; who is not is given no new task and keeps the one they are on.
- **A task** is accepted first (its Occupying) and then asked for step by step (`RemoveUnit`, `ClearFault`,
  `InspectUnit`), each done, with what was found where it matters, or not. One task at a time.

`server/worklist` keeps two sides apart. Port 3004 is the device's: `POST /operators/<id>/<Skill>` is held until the person
has answered, `GET /operators/<id>/state` says whom they serve; the DMP calls it over the lab's network, nginx does not
serve it. Port 3005 (loopback) is the person's, behind nginx at `/api/worklist`. Nothing is stored: a call is listed as long
as the DMP waits for it (at most 15 minutes), so restarting the web UI fails the calls that wait and frees everyone. The DMP
does not notice when the executor behind it is gone; a task that ended releases its calls with it, and a task nobody
releases (bt-controller restarted) is left with **Leave it**.

Nobody signs in: who opens the page can answer for any operator, as with the orders. An e-signature is still to come.
