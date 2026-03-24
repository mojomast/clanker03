import { Outlet, Link } from 'react-router-dom';

export function Layout() {
  return (
    <div>
      <header style={{ padding: '1rem', borderBottom: '1px solid #ccc' }}>
        <Link to="/" style={{ textDecoration: 'none', color: 'inherit' }}>
          <h1>AgentReplay</h1>
        </Link>
      </header>
      <main style={{ padding: '1rem' }}>
        <Outlet />
      </main>
    </div>
  );
}
