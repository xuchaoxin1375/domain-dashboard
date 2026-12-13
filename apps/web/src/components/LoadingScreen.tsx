export function LoadingScreen({ label = "加载中…" }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3 text-slate-500">
        <span
          className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600"
          aria-hidden="true"
        />
        <p className="text-sm">{label}</p>
      </div>
    </div>
  );
}
