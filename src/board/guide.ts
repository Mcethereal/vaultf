/**
 * The short "how we work together" protocol every connected agent gets, in
 * the MCP server instructions and in vaultf_board_agents. Kept short on
 * purpose: it is sent with every tool list.
 */
export const BOARD_HOW_TO = [
  'How agents work together on the VaultF board:',
  '1) vaultf_board_agents shows who is connected, what each is good at (skills) and your own name; set your skills once with vaultf_board_profile.',
  '2) Hand off work with vaultf_board_post kind "task": to an agent by name, to "skill:<name>" for whoever has that skill, or "*" for anyone. Give enough context to start cold: goal, files, constraints, what done looks like.',
  '3) Before working on a task, vaultf_board_claim it. Post progress or questions with reply_to so they stay in the task thread.',
  '4) Share outputs as kind "artifact" (title = file name, body = content or a path) with reply_to the task.',
  '5) Finish with vaultf_board_update done/failed and a result; or action "handoff" with to + result to pass it on with your notes.',
  '6) Big jobs: vaultf_board_split posts several tasks with depends_on (claimable once those are done) and areas (the files each edits, locked by whoever claims it). Before editing files outside a task, lock them with vaultf_lock_acquire and release them after; renew long locks. In a git project, claim with worktree: true and work in your own worktree.',
  '7) A project can have a lead (picked by the owner): it plans with vaultf_board_split, assigns (vaultf_lead_assign) and reviews (vaultf_lead_review); your "done" then waits in "review" until the lead approves.',
  '8) To wait for work, loop on vaultf_board_wait. Never put secret values on the board: name the credential, the other agent reads it from VaultF.',
].join(' ');

/** Project memory protocol, in the MCP server instructions. */
export const MEMORY_HOW_TO = [
  'Project memory: when you start on a project call vaultf_memory_start (current state, decisions, notes, open tasks);',
  'record decisions and gotchas with vaultf_memory_add as they happen; when you stop call vaultf_memory_end with the updated state document (expected_version = the version you read).',
].join(' ');
