export function FormAlert({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-status-attention-bg px-3 py-2 text-sm text-status-attention-fg">
      {message}
    </p>
  );
}
