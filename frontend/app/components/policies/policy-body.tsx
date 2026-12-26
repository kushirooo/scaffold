import { policyBodyBlocks } from '@/lib/policies';

export default function PolicyBody({ body }: { body: string }) {
  return (
    <div className="space-y-4 text-sm leading-normal text-body">
      {policyBodyBlocks(body).map((block, index) => block.type === 'heading' ? (
        <h2 key={`heading-${index}`} className="pt-2 text-xl font-semibold text-ink">{block.text}</h2>
      ) : (
        <p key={`paragraph-${index}`} className="whitespace-pre-wrap">{block.text}</p>
      ))}
    </div>
  );
}
