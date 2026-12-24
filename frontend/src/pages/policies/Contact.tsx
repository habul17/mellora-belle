import { business } from "../../lib/business";
import GrievanceOfficer from "../../components/GrievanceOfficer";
import PolicyPage from "../../components/PolicyPage";

function Contact() {
    return (
        <PolicyPage title="Contact us">
            <h1>Contact us</h1>
            <p>Questions about an order, a size or a return? We're happy to help.</p>

            <section>
                <h2>Reach us</h2>
                <p>
                    Email: <a href={`mailto:${business.email}`}>{business.email}</a><br />
                    Phone: <a href={business.phoneHref}>{business.phone}</a><br />
                    Instagram: <a href={business.instagram.url} target="_blank" rel="noopener noreferrer">{business.instagram.handle}</a>
                </p>
                <p>Please include your order number if your question is about an order.</p>
            </section>

            <section>
                <h2>Who we are</h2>
                <p>
                    {business.name} is run by {business.legalName}.<br />
                    {business.address || business.city}
                </p>
            </section>

            <GrievanceOfficer />
        </PolicyPage>
    );
}

export default Contact
