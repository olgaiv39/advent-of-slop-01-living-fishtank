# Contributing

Start with the [development guide](docs/development.md). Open a focused pull request against main. Describe the affected behaviour and attach validation evidence. The repository owner handles merging and branch cleanup.

For container-based contributions, see the [Docker guide](docs/docker.md).

### Aquarium storage

IndexedDB saves compare the observed record and write its replacement in
one readwrite transaction. The first successful write of a historical
save adds a revision without changing the saved aquarium schema. After
a conflict, the tab retains its in-memory aquarium. The replacement action
consents to the record observed for that prompt; a later change requires a
new choice. A confirmed deletion requires an explicit new save.
