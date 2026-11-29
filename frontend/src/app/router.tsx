import { createBrowserRouter } from 'react-router';

import { NotFoundPage } from './routes/NotFoundPage';

export const router = createBrowserRouter([{ path: '*', element: <NotFoundPage /> }]);
