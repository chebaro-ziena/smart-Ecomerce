import { connection } from "next/server";
import { getFailedJobs, getQueueOverview } from "@/lib/services/job-monitor.service";
import { RetryJobButton } from "@/components/admin/RetryJobButton";

const COUNT_KEYS = ["waiting", "active", "delayed", "failed", "completed"] as const;

/** Admin-only (guarded by the admin layout). Shows no job payloads. */
export default async function AdminJobsPage() {
  await connection();

  let data: { queues: Awaited<ReturnType<typeof getQueueOverview>>; failed: Awaited<ReturnType<typeof getFailedJobs>> };
  try {
    data = { queues: await getQueueOverview(), failed: await getFailedJobs() };
  } catch {
    return <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">Queue backend (Redis) is unavailable.</p>;
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Queues</h2>
        <table className="w-full overflow-hidden rounded-lg border bg-white text-sm">
          <thead className="bg-slate-50 text-left">
            <tr>
              <th className="px-3 py-2">Queue</th>
              {COUNT_KEYS.map((key) => (
                <th key={key} className="px-3 py-2 capitalize">{key}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.queues.map(({ queue, counts }) => (
              <tr key={queue} className="border-t">
                <td className="px-3 py-2 font-medium">{queue}</td>
                {COUNT_KEYS.map((key) => (
                  <td key={key} className={`px-3 py-2 tabular-nums ${key === "failed" && counts.failed > 0 ? "font-semibold text-red-600" : ""}`}>
                    {counts[key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Failed jobs</h2>
        {data.failed.length === 0 ? (
          <p className="text-sm text-slate-500">No failed jobs.</p>
        ) : (
          <table className="w-full overflow-hidden rounded-lg border bg-white text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-3 py-2">Queue / job</th>
                <th className="px-3 py-2">Attempts</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2">Failed at</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.failed.map((job) => (
                <tr key={`${job.queue}:${job.id}`} className="border-t align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{job.queue} / {job.name}</div>
                    <div className="text-xs text-slate-500">{job.id}</div>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{job.attemptsMade}/{job.maxAttempts}</td>
                  <td className="px-3 py-2 font-mono text-xs">{job.reason}</td>
                  <td className="px-3 py-2 text-xs">{job.failedAt ?? "—"}</td>
                  <td className="px-3 py-2"><RetryJobButton queue={job.queue} jobId={job.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
