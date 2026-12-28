interface UserGreetingProps {
  greeting: string;
}

export function UserGreeting({ greeting }: UserGreetingProps) {
  return (
    <div className="px-1">
      <h1 className="t-page text-neutral-900">
        {greeting}
      </h1>
    </div>
  );
}
