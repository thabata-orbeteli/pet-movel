export default function EmConstrucao({ titulo }: { titulo: string }) {
  return (
    <main className="p-4 sm:p-6">
      <h1 className="text-2xl font-bold">{titulo}</h1>
      <p className="text-suave mt-2">Em construção.</p>
    </main>
  )
}
