/** A page that has its place in the sidebar and no content yet. */
export function PageStub({ title }: { title: string }) {
  return (
    <section className='flex min-h-0 flex-1 flex-col px-6 pt-5'>
      <h1 className='text-[22px] leading-7 font-semibold tracking-[-0.015em]'>{title}</h1>
    </section>
  );
}
