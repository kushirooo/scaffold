import PolicyAdminForm from '@/components/policies/policy-admin-form';

export default async function EditPolicyPage({ params }: { params: Promise<{ policyId: string }> }) {
  const { policyId } = await params;
  return <PolicyAdminForm mode="edit" policyId={policyId} />;
}
