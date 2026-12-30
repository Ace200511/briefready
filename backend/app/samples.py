from typing import List, TypedDict


class SampleRequest(TypedDict):
    id: str
    label: str
    channel: str
    text: str


SAMPLE_REQUESTS: List[SampleRequest] = [
    {
        "id": "bakery-whatsapp",
        "label": "Bakery Website (WhatsApp)",
        "channel": "WhatsApp",
        "text": (
            "Hey! We need a simple, modern 3-page website for our neighborhood bakery ASAP "
            "(Home, Menu, Contact). Show our cake catalog and a clean inquiry button. "
            "Maybe add WhatsApp order links too. Call me at +91 98765-43210 or email "
            "orders@crumbcraftbakery.in if anything is unclear."
        ),
    },
    {
        "id": "saas-slack",
        "label": "SaaS Admin Dashboard (Slack)",
        "channel": "Slack",
        "text": (
            "Need a fast, scalable React admin dashboard with CSV export and basic role-based "
            "views for our ops team. Keep the UI super clean and user-friendly. Probably dark mode "
            "as well, etc. Should connect seamlessly to our existing backend API, let's get a first "
            "version out soon."
        ),
    },
    {
        "id": "clinic-email",
        "label": "Clinic Booking Page (Email)",
        "channel": "Email",
        "text": (
            "Hi, we would like a professional, mobile-friendly landing page with an appointment "
            "booking form for our dental clinic. Launch target is February 15, 2027. Our logo and "
            "doctor photos are ready in Google Drive and our clinic manager will share them. "
            "Make it look nice and easy to use for patients."
        ),
    },
]