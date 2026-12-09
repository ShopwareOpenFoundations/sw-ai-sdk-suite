# Bootstrap of a new plugin

Entered from step 0 of `sw-implement-feature`, before any AC, when the spec's plugin does not exist yet or its skeleton is incomplete. A new plugin is part of the feature, not of the environment: never send the user to `sw-setup` for it, because `sw-setup` only looks at plugin folders that already exist.

**The spec decides, this skill executes.** Everything comes from §3 *Plugin bootstrap*. Never choose a name, file, constraint or command here.

| State | Action |
| --- | --- |
| block filled, folder absent | execute it |
| block filled, folder present, some listed files missing | an interrupted bootstrap: create only the missing files, never overwrite one |
| new plugin, but the block is missing or has an empty or `_TBD_` row | stop, write nothing: `The spec does not say how to create the plugin. Run sw-design-solution <spec path> to add it, then re-run this skill.` Name the missing rows |
| block says "none, existing plugin", folder absent | stop, the checkout or the spec is wrong: report it |

## Execute

1. Spawn `sw-php-backend-developer` with the spec path, the block, and the detected version and evidence. It creates exactly the listed files, with nothing of the feature in them.
2. Run the block's commands in the given order and place, and compare with its expected result.
3. A command fails because of a typo or a syntax error in a created file → fix the file. It fails because the block itself is wrong → stop and report the row: the correction belongs in `sw-design-solution`. Runtime not running → stop and say which service to start.

Then continue with the build order **in the same run**, without asking and without a report in between. Files created here count as explained by the spec in the scope check of the first AC.
