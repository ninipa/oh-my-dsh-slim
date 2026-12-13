---
name: verification-planning
description: Use before implementing a complex change when it is unclear how to verify the behavior, especially across runtime, process, or configuration boundaries.
user-invocable: false
---

# Verification Planning

Before implementation, turn the user's expected outcome into a small verification plan.

1. **State the expected behavior.** Describe what the user should be able to observe, the conditions under which it should happen, and an important regression to rule out.
2. **Find the observation point.** Trace the change through its normal entry point. Identify the output, event, request, or state transition that would show it worked. Include a case that could fail even if the changed configuration or code looked correct.
3. **Choose the smallest useful check.** Prefer checks already available in the project. Use a narrowly scoped fixture or probe when the decisive behavior is otherwise hard to observe. Broaden the check if an important failure would escape it.
4. **Assign a verification owner.** Before dispatching work, name who will run each check, at what point, and what result they should collect. Include that expectation in the relevant delegation and reuse still-valid evidence.
5. **Verify the integrated result.** Compare the observation with the expected behavior. Record what the check established and any material uncertainty left open.

For a model change that should take effect in the same DSH session, record the model used by an initial delegation, change the setting, and inspect the route of a second delegation in that session. The second request provides the evidence for the claim.
