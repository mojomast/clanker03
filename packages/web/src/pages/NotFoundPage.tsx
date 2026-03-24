import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div>
      <h2>404 - Not Found</h2>
      <p>The page you're looking for doesn't exist.</p>
      <Link to="/">Go back home</Link>
    </div>
  );
}
