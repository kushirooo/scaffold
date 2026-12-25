import { policyBodyBlocks } from '@/lib/policies';

export default function PolicyBody({ body }: { body: string }) {
  return (
    <div className="space-y-4 text-sm leading-7 text-text-secondary sm:text-base">
      {policyBodyBlocks(body).map((block, index) => block.type === 'heading' ? (
        <h2 key={`heading-${index}`} className="pt-3 text-xl font-semibold leading-7 text-text-primary sm:text-2xl">{block.text}</h2>
      ) : (
        <p key={`paragraph-${index}`} className="whitespace-pre-wrap">{block.text}</p>
      ))}
    </div>
  );
}

