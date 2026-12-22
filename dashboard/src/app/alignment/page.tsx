import AlignmentMatrix from '@/components/AlignmentMatrix'

export const metadata = {
  title: 'JD Alignment Matrix | Wave Application',
  description: 'Requirement-to-evidence mapping for the Senior ML Engineer (LLM & Voice) role at Wave.',
}

export default function AlignmentPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <p className="eyebrow font-mono text-wave-cyan">Requirements Mapping</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          <span className="bg-gradient-to-r from-wave-cyan to-wave-accent bg-clip-text text-transparent">
            JD Alignment Matrix
          </span>
        </h1>
        <p className="text-muted-foreground">
          Each requirement from the job description mapped to specific evidence, projects,
          and strength level. Required, bonus, and Wave stack competencies are all covered.
        </p>
      </div>
      <AlignmentMatrix />
    </div>
  )
}
