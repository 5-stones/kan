import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import CardView, { CardRightPanel } from "~/views/card";

const CardPage: NextPageWithLayout = () => {
  return (
    <>
      <CardView />
      <Popup />
    </>
  );
};

CardPage.getLayout = (page) =>
  getDashboardLayout(page, (
    // coraggio: side panel from 1024px; narrower screens show it inline below the name
    <div className="card-detail-side-panel hidden h-full lg:block">
      <CardRightPanel />
    </div>
  ), true);

export default CardPage;
