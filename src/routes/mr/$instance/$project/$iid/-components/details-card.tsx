import { type ReactNode } from 'react';

import { Card } from '@/components/global/card';

import { COPY } from '@/constants';

const copy = COPY.mr.people;

/** The card that holds reviewers, assignees, labels and the milestone, with what each host has. */
export function DetailsCard({ children }: { children: ReactNode }) {
  return (
    <Card title={copy.details} bodyClassName='p-0'>
      {children}
    </Card>
  );
}
