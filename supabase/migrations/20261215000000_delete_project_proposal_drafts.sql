-- Allow removing an editable proposal without removing the quote it belongs to.
-- Keep active signing requests and completed documents intact.
DROP POLICY IF EXISTS quote_proposals_delete_draft ON public.quote_proposals;
CREATE POLICY quote_proposals_delete_draft ON public.quote_proposals
  FOR DELETE TO authenticated
  USING (
    organization_id IN (
      SELECT organization_id FROM public.organization_memberships WHERE user_id = auth.uid()
    )
    AND EXISTS (SELECT 1 FROM public.quotes q WHERE q.id = quote_proposals.quote_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.proposal_signatures s
      WHERE s.proposal_id = quote_proposals.id
        AND s.status IN ('sent', 'viewed', 'completed')
    )
  );
