import type {
  JobProgress,
  ParsedResource,
  Project,
  SafeProviderProfile,
  TranslationBatch,
  TranslationJob,
  TranslationProfile,
  TranslationRecord,
  ValidationIssue,
} from "@loc/core";

export class LocalizationClient {
  constructor(readonly baseUrl = "http://127.0.0.1:4317") {}

  listProjects(): Promise<Project[]> {
    return this.request("/api/projects");
  }

  inspectProject(
    id: string,
  ): Promise<Project & { resources: ParsedResource[]; jobs: TranslationJob[] }> {
    return this.request(`/api/projects/${id}`);
  }

  inspectResource(id: string): Promise<ParsedResource> {
    return this.request(`/api/resources/${id}`);
  }

  listProfiles(): Promise<TranslationProfile[]> {
    return this.request("/api/profiles");
  }

  listProviders(): Promise<SafeProviderProfile[]> {
    return this.request("/api/providers");
  }

  listJobs(): Promise<Array<TranslationJob & { progress: JobProgress }>> {
    return this.request("/api/jobs");
  }

  createJob(input: {
    projectId: string;
    resourceId: string;
    profileId: string;
  }): Promise<TranslationJob> {
    return this.request("/api/jobs", { method: "POST", body: JSON.stringify(input) });
  }

  controlJob(jobId: string, action: "start" | "pause" | "resume" | "cancel" | "retry") {
    return this.request<TranslationJob>(`/api/jobs/${jobId}/${action}`, { method: "POST" });
  }

  getJob(jobId: string): Promise<TranslationJob & { progress: JobProgress }> {
    return this.request(`/api/jobs/${jobId}`);
  }

  getBatches(jobId: string): Promise<TranslationBatch[]> {
    return this.request(`/api/jobs/${jobId}/batches`);
  }

  getTranslations(jobId: string): Promise<TranslationRecord[]> {
    return this.request(`/api/jobs/${jobId}/translations`);
  }

  getIssues(jobId: string): Promise<ValidationIssue[]> {
    return this.request(`/api/jobs/${jobId}/issues`);
  }

  validate(jobId: string): Promise<{ valid: boolean; issues: ValidationIssue[] }> {
    return this.request(`/api/jobs/${jobId}/validate`, { method: "POST" });
  }

  async export(jobId: string): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/jobs/${jobId}/export`, { method: "POST" });
    if (!response.ok) throw await responseError(response);
    return response.text();
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
    if (!response.ok) throw await responseError(response);
    return (await response.json()) as T;
  }
}

async function responseError(response: Response): Promise<Error> {
  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return new Error(payload?.error?.message ?? `Request failed with HTTP ${response.status}`);
}
