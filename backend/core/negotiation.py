from rest_framework.negotiation import BaseContentNegotiation


class AlwaysJSON(BaseContentNegotiation):
    """Answers in JSON whatever format the caller says it accepts, so no webhook is refused over a header."""

    def select_parser(self, request, parsers):
        for parser in parsers:
            if parser.media_type == '*/*' or parser.media_type in (request.content_type or ''):
                return parser
        return None

    def select_renderer(self, request, renderers, format_suffix=None):
        renderer = renderers[0]
        return renderer, renderer.media_type
