// @ts-nocheck
/* eslint-disable */
import { WorkflowEntrypoint } from "cloudflare:workers";

export class CI extends WorkflowEntrypoint {
	async run(event: any, step: any) {
		const { checkout } = event.payload;

		const installStart = Date.now();
		const install = await step.runner(
			"install",
			{ timeout: "8 minutes", retries: { limit: 1, delay: "5 seconds" } },
			{
				command: "cd repo && cat package.json bun.lock >/dev/null && bun install --frozen-lockfile",
				env: {"CI_REPO":"dinasaur404/vibesdk-production-2"},
				inputs: [checkout],
				outputs: { modules: "repo/node_modules" },
				instanceSize: "standard-3",
				cache: "auto",
			},
		);
		const installMs = Date.now() - installStart;

		const runStep = async (name: string, command: string) => {
			const t0 = Date.now();
			const res = await step.runner(
				name,
				{ timeout: "8 minutes" },
				{
					command,
					inputs: [checkout, install.outputs.modules],
					instanceSize: "standard-3",
					allowFailure: true,
				},
			);
			return {
				name,
				passed: res.exitCode === 0,
				exitCode: res.exitCode,
				cached: res.cached === true,
				durationMs: Date.now() - t0,
				logs: res.logs?.data ?? "",
			};
		};

		const checks = [
			{ name: "lint", command: "cd repo && bun run lint -- --ignore-pattern \".cloudflare/**\"" },
			{ name: "build", command: "cd repo && bun run build" },
		];

		const checkResults = await Promise.all(
			checks.map((c) => runStep(c.name, c.command)),
		);

		const steps = [
			{
				name: "install",
				passed: install.exitCode === 0,
				exitCode: install.exitCode,
				cached: install.cached === true,
				durationMs: installMs,
				logs: install.logs?.data ?? "",
			},
			...checkResults,
		];

		const failed = steps.filter((s) => !s.passed);
		return {
			passed: failed.length === 0,
			steps,
			logs: failed.map((s) => `=== ${s.name} ===\n${s.logs}`).join("\n\n"),
		};
	}
}
