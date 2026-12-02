type SectionHeadingProps = {
  title: string;
  description?: string;
  action?: React.ReactNode;
};

export default function SectionHeading({ title, description, action }: SectionHeadingProps) {
  if (action) {
    return (
      <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-12">
        <HeadingText title={title} description={description} />
        <div className="shrink-0">{action}</div>
      </div>
    );
  }

  return (
    <div className="mb-10 max-w-2xl text-left lg:mb-12">
      <HeadingText title={title} description={description} />
    </div>
  );
}

function HeadingText({ title, description }: Omit<SectionHeadingProps, "action">) {
  return (
    <div>
      <h2 className="text-3xl font-extrabold uppercase tracking-tighter text-heading md:text-4xl">
        {title}
      </h2>
      {description && <p className="mt-3 text-base leading-relaxed text-body">{description}</p>}
    </div>
  );
}
