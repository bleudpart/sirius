import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

import sirius_brain as brain


@pytest.fixture(autouse=True)
def isolated_providers(monkeypatch):
    monkeypatch.setattr(brain, "ENV_CEREBRAS_KEY", "")
    brain._cerebras_clients.clear()
    monkeypatch.setattr(brain, "ENV_K3_KEY", "")
    monkeypatch.setattr(brain, "ENV_GROQ_LLM_KEY", "")
    monkeypatch.setattr(brain, "ENV_SERP_KEY", "")
    monkeypatch.setattr(brain, "_research_briefing_follow_up", AsyncMock(return_value=""))
    monkeypatch.setattr(brain, "_research_current_prices", AsyncMock(return_value=""))


@pytest.mark.parametrize("stream", [False, True])
def test_kimi_writes_deep_answers_from_collected_sources(monkeypatch, stream):
    provider, create = fake_provider(stream=stream)
    monkeypatch.setattr(brain, "k3_client", lambda key: provider)
    source = "- Décision publique | Journal Exemple\n  Source vérifiée pour l'analyse."
    monkeypatch.setattr(brain, "_answer_context", AsyncMock(return_value=(source, "")))

    async def run():
        kwargs = {"mode": "profond", "keys": {"k3": "fake-kimi"}}
        if stream:
            return "".join([part async for part in brain.ask_sirius_stream("Explique cette décision", **kwargs)])
        return (await brain.ask_sirius("Explique cette décision", **kwargs))["reponse"]

    assert "décision utile" in asyncio.run(run())
    payload = create.call_args.kwargs
    assert payload["model"] == brain.K3_MODEL
    assert payload["max_tokens"] == 2600
    assert payload["timeout"] == (35.0 if stream else 20.0)
    assert payload["temperature"] == 0.6
    assert payload["extra_body"] == {"thinking": {"type": "disabled"}}
    assert "Source vérifiée pour l'analyse." in payload["messages"][0]["content"]
    assert "tu rédiges directement la réponse finale" in payload["messages"][0]["content"]


def test_personal_groq_is_not_replaced_by_owner_cerebras(monkeypatch):
    monkeypatch.setattr(brain, "ENV_CEREBRAS_KEY", "owner-cerebras")
    service, key, endpoint, _ = brain.fast_provider({"groq_key": "personal-groq"})
    assert (service, key, endpoint) == ("groq", "personal-groq", brain.GROQ_LLM_ENDPOINT)


def test_cerebras_clients_reuse_transport_without_sharing_credentials(monkeypatch):
    transport = SimpleNamespace(is_closed=False)
    monkeypatch.setattr(brain, "_cerebras_transport", transport)
    created = []
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: created.append(kwargs) or SimpleNamespace())
    first = brain.fast_client("cerebras", "personal-one")
    second = brain.fast_client("cerebras", "personal-two")
    assert first is brain.fast_client("cerebras", "personal-one")
    assert second is not first
    assert [item["api_key"] for item in created] == ["personal-one", "personal-two"]
    assert all(item["http_client"] is transport for item in created)


def test_cerebras_warmup_does_not_send_credentials_or_generate_text(monkeypatch):
    transport = SimpleNamespace(is_closed=False, head=AsyncMock())
    monkeypatch.setattr(brain, "_cerebras_transport", transport)
    prepare = AsyncMock()
    monkeypatch.setattr(brain.asyncio, "to_thread", prepare)
    asyncio.run(brain.warm_cerebras_connection())
    prepare.assert_awaited_once_with(brain.importlib.import_module, "openai.resources.chat.completions")
    transport.head.assert_awaited_once_with(f"{brain.CEREBRAS_ENDPOINT}/models", timeout=4.0)


def test_cerebras_transport_keeps_idle_connections_and_closes_on_shutdown(monkeypatch):
    transport = SimpleNamespace(is_closed=False, aclose=AsyncMock())
    options = []
    monkeypatch.setattr(brain, "_cerebras_transport", None)
    monkeypatch.setattr(brain, "DefaultAsyncHttpxClient", lambda **kwargs: options.append(kwargs) or transport)
    assert brain.cerebras_transport() is brain.cerebras_transport()
    assert options[0]["limits"].keepalive_expiry == 120
    asyncio.run(brain.close_cerebras_connections())
    transport.aclose.assert_awaited_once()
    assert brain._cerebras_transport is None
    assert not brain._cerebras_clients


def test_cerebras_warmup_offline_is_logged_without_blocking_chat(monkeypatch, caplog):
    import httpx
    transport = SimpleNamespace(is_closed=False, head=AsyncMock(side_effect=httpx.ConnectError("offline")))
    monkeypatch.setattr(brain, "_cerebras_transport", transport)
    monkeypatch.setattr(brain.asyncio, "to_thread", AsyncMock())
    with caplog.at_level("INFO"):
        asyncio.run(brain.warm_cerebras_connection())
    assert "Préchauffage Cerebras indisponible : ConnectError" in caplog.text


@pytest.mark.parametrize("tokens", [64, 200, 512, 1000, 1200, 2600])
def test_cerebras_reserves_reasoning_budget_without_changing_groq(tokens):
    assert brain.fast_options("cerebras", tokens)["max_completion_tokens"] == tokens + 2048
    assert brain.fast_options("groq", tokens)["max_tokens"] == tokens


def test_cerebras_owner_key_respects_expired_trial(monkeypatch):
    from provider_access import provider_scope
    monkeypatch.setattr(brain, "ENV_CEREBRAS_KEY", "owner-cerebras")
    with provider_scope({"role": "user"}, {}):
        assert brain.fast_provider()[1] == ""
    with provider_scope({"role": "user"}, {"cerebras": "personal-cerebras"}):
        assert brain.fast_provider()[1] == "personal-cerebras"


class Stream:
    def __aiter__(self):
        return self.chunks()

    async def chunks(self):
        for index, text in enumerate(["La décision utile. ", "Son explication."]):
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=text), finish_reason="stop" if index else None)])


def fake_provider(*, stream=False):
    completions = SimpleNamespace(create=AsyncMock(
        return_value=Stream() if stream else SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(
                content='{"reponse":"La décision utile.","memoire":[],"popups":[]}'
            ))]
        )
    ))
    provider = SimpleNamespace(chat=SimpleNamespace(completions=completions))
    provider.with_options = lambda **kwargs: provider
    return provider, completions.create


def test_first_visible_text_deadline_covers_stream_creation():
    async def run():
        provider, create = fake_provider(stream=True)
        started = asyncio.Event()
        cancelled = asyncio.Event()

        async def blocked_create(**kwargs):
            started.set()
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()

        create.side_effect = blocked_create
        with pytest.raises(TimeoutError):
            await anext(brain._stream_visible_text(provider, {}, first_text_timeout=0.02))
        assert started.is_set()
        assert cancelled.is_set()

    asyncio.run(run())


def test_reasoning_only_stream_cannot_extend_first_visible_text_deadline():
    class ReasoningStream:
        close = AsyncMock()

        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            while True:
                await asyncio.sleep(0.005)
                yield SimpleNamespace(choices=[SimpleNamespace(
                    delta=SimpleNamespace(content=None, reasoning_content="Analyse"), finish_reason=None,
                )])

    async def run():
        provider, create = fake_provider(stream=True)
        stream = ReasoningStream()
        create.return_value = stream
        with pytest.raises(TimeoutError):
            await anext(brain._stream_visible_text(provider, {}, first_text_timeout=0.02))
        stream.close.assert_awaited_once()

    asyncio.run(run())


def test_visible_stream_continues_after_first_text_deadline_and_closes():
    class SlowStream:
        close = AsyncMock()

        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Bonjour."), finish_reason=None)])
            await asyncio.sleep(0.04)
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="La suite."), finish_reason="stop")])

    async def run():
        provider, create = fake_provider(stream=True)
        stream = SlowStream()
        create.return_value = stream
        assert [part async for part in brain._stream_visible_text(
            provider, {}, first_text_timeout=0.02,
        )] == ["Bonjour.", "La suite."]
        stream.close.assert_awaited_once()

    asyncio.run(run())


def test_truncated_stream_raises_instead_of_confirming_a_partial_answer(monkeypatch):
    class TruncatedStream:
        close = AsyncMock()

        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Selon les données par fr"), finish_reason=None)])
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=None), finish_reason="length")])

    provider, create = fake_provider(stream=True)
    stream = TruncatedStream()
    create.return_value = stream
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)
    parts = []

    async def run():
        async for part in brain.ask_sirius_stream("Explique cette décision", keys={"groq_key": "fake-groq"}):
            parts.append(part)

    with pytest.raises(brain.ModelResponseIncompleteError, match="limite"):
        asyncio.run(run())
    assert parts == ["Selon les données par fr"]
    create.assert_awaited_once()
    stream.close.assert_awaited_once()


def test_truncated_kimi_http_answer_falls_back_without_accepting_its_partial_json(monkeypatch):
    kimi, create = fake_provider()
    create.return_value.choices[0].finish_reason = "length"
    fast, fast_create = fake_provider()
    monkeypatch.setattr(brain, "k3_client", lambda key: kimi)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: fast)
    result = asyncio.run(brain.ask_sirius(
        "Explique cette décision", mode="profond",
        keys={"groq_key": "fake-groq", "k3": "fake-kimi"},
    ))
    assert result["reponse"] == "La décision utile."
    create.assert_awaited_once()
    fast_create.assert_awaited_once()

@pytest.mark.parametrize("finish_reason", [None, "content_filter"])
def test_stream_without_completion_is_not_accepted(monkeypatch, finish_reason):
    class IncompleteStream:
        close = AsyncMock()

        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            yield SimpleNamespace(choices=[SimpleNamespace(
                delta=SimpleNamespace(content="Début de réponse."), finish_reason=finish_reason,
            )])

    provider, create = fake_provider(stream=True)
    stream = IncompleteStream()
    create.return_value = stream
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)
    parts = []

    async def run():
        async for part in brain.ask_sirius_stream("Explique cette décision", keys={"groq_key": "fake-groq"}):
            parts.append(part)

    with pytest.raises(RuntimeError, match="confirmation|filtrage"):
        asyncio.run(run())
    assert parts == ["Début de réponse."]
    create.assert_awaited_once()
    stream.close.assert_awaited_once()


def test_first_text_timeout_falls_back_to_fast_provider(monkeypatch, caplog):
    kimi, kimi_create = fake_provider(stream=True)
    kimi_create.side_effect = TimeoutError("Premier texte indisponible")
    fast, fast_create = fake_provider(stream=True)
    monkeypatch.setattr(brain, "k3_client", lambda key: kimi)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: fast)

    async def run():
        return [part async for part in brain.ask_sirius_stream(
            "Explique cette décision", mode="profond",
            keys={"groq_key": "fake-groq", "k3": "fake-kimi"},
        )]

    assert asyncio.run(run()) == ["La décision utile. ", "Son explication."]
    kimi_create.assert_awaited_once()
    fast_create.assert_awaited_once()
    assert "Premier texte indisponible" in caplog.text


@pytest.mark.parametrize("stream", [False, True])
def test_news_answers_have_detail_guidance_and_larger_budget(monkeypatch, stream):
    provider, create = fake_provider(stream=stream)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)

    async def run():
        kwargs = {"keys": {"groq_key": "fake-groq"}}
        if stream:
            return "".join([part async for part in brain.ask_sirius_stream("Explique les actualités du jour", **kwargs)])
        return await brain.ask_sirius("Explique les actualités du jour", **kwargs)

    asyncio.run(run())
    payload = create.call_args.kwargs
    assert payload["max_tokens"] == 2200
    assert "250 à 450 mots" in payload["messages"][0]["content"]
    assert "sans les mélanger" in payload["messages"][0]["content"]
    assert "aucune source récente" in payload["messages"][0]["content"]


def test_news_depth_does_not_force_a_long_answer_after_a_pause():
    assert brain._is_news_request("Explique les conséquences\nCONTEXTE DU DERNIER BRIEFING :\nActualités")
    assert not brain._is_news_request("Merci\nCONTEXTE DU DERNIER BRIEFING :\nActualités")
    assert not brain._is_news_request("Bonjour")


def test_research_sources_are_collected_concurrently(monkeypatch):
    async def run():
        research_started = asyncio.Event()
        prices_started = asyncio.Event()

        async def research(*args, **kwargs):
            research_started.set()
            await asyncio.wait_for(prices_started.wait(), 0.5)
            return "- Actualité | Journal Exemple\n  Analyse source."

        async def prices(*args, **kwargs):
            prices_started.set()
            await asyncio.wait_for(research_started.wait(), 0.5)
            return ""

        monkeypatch.setattr(brain, "_research_briefing_follow_up", research)
        monkeypatch.setattr(brain, "_research_current_prices", prices)
        return await brain._answer_context(
            "actualité approfondie sur l'économie CONTEXTE DU DERNIER BRIEFING :\nRésumé",
            "profond",
            "",
        )

    assert asyncio.run(run()) == (
        "- Actualité | Journal Exemple\n  Analyse source.",
        "",
    )


def test_stream_kimi_fallback_does_not_restart_groq_or_research(monkeypatch):
    provider, create = fake_provider(stream=True)
    monkeypatch.setattr(brain, "k3_client", lambda key: provider)
    restart = AsyncMock(side_effect=AssertionError("The HTTP path must not be restarted"))
    monkeypatch.setattr(brain, "ask_sirius", restart)

    async def run():
        return "".join([part async for part in brain.ask_sirius_stream(
            "Explique cette décision", keys={"k3": "fake-kimi"}
        )])

    assert asyncio.run(run()) == "La décision utile. Son explication."
    restart.assert_not_called()
    assert create.call_args.kwargs["stream"] is True
    brain._research_briefing_follow_up.assert_awaited_once()
    brain._research_current_prices.assert_awaited_once()


def test_kimi_deep_answer_uses_history_without_retries(monkeypatch):
    provider, create = fake_provider()
    options = []
    provider.with_options = lambda **kwargs: options.append(kwargs) or provider
    monkeypatch.setattr(brain, "k3_client", lambda key: provider)
    monkeypatch.setattr(brain, "_answer_context", AsyncMock(return_value=("", "")))
    result = asyncio.run(brain.ask_sirius(
        "Et pour le second choix ?",
        mode="profond",
        keys={"k3": "fake-kimi"},
        history=[{"role": "assistant", "content": "Deux choix : A et B."}],
    ))
    assert "décision utile" in result["reponse"]
    assert options == [{"max_retries": 0}]
    payload = create.call_args.kwargs
    assert payload["timeout"] == 20.0
    assert payload["max_tokens"] == 2600
    assert {"role": "assistant", "content": "Deux choix : A et B."} in payload["messages"]
    assert "tu rédiges directement la réponse finale" in payload["messages"][0]["content"]


@pytest.mark.parametrize("stream", [False, True])
def test_normal_mode_improves_answer_guidance_without_an_extra_reflection_call(monkeypatch, stream):
    provider, create = fake_provider(stream=stream)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)

    async def run():
        kwargs = dict(keys={"groq_key": "fake-groq", "k3": "fake-kimi"})
        if stream:
            return [part async for part in brain.ask_sirius_stream("Explique cette décision", **kwargs)]
        return await brain.ask_sirius("Explique cette décision", **kwargs)

    asyncio.run(run())
    payload = create.call_args.kwargs
    assert "Commence par une phrase courte" in payload["messages"][0]["content"]
    assert "Distingue les faits des hypothèses" in payload["messages"][0]["content"]
    assert payload["max_tokens"] == 1200
    assert payload["extra_body"] == {"reasoning_effort": "low"}


@pytest.mark.parametrize("prompt, expected", [
    ("Bonjour Sirius", False),
    ("Quelle heure est-il ?", False),
    ("Mets la musique un peu plus fort", False),
    ("Réfléchis bien", True),
    ("Calcule la marge si je vends un plat 18 euros avec 5,40 de matière", True),
    ("Vaut-il mieux embaucher un commis ou acheter un four mixte ?", True),
    ("Combien me coûte 12 kilos à 7,5 euros le kilo ?", True),
])
def test_reflection_triggers_only_on_demanding_questions(prompt, expected):
    assert brain.needs_reflection(prompt) is expected


def test_reflection_is_skipped_in_turbo_and_left_to_kimi_in_deep_mode():
    prompt = "Vaut-il mieux embaucher un commis ou acheter un four mixte ?"
    assert brain.reflection_required(prompt, "normal")
    assert not brain.reflection_required(prompt, "turbo")
    assert not brain.reflection_required(prompt, "profond")


def test_reflection_options_use_short_medium_reasoning():
    assert brain.fast_options("cerebras", 1200, "medium") == {
        "max_completion_tokens": 1200 + brain.REFLECTION_THINKING_TOKENS,
        "extra_body": {"reasoning_effort": "medium", "reasoning_format": "hidden"},
    }
    groq = brain.fast_options("groq", 1200, "medium")
    assert groq["max_tokens"] == 1200 + brain.REFLECTION_THINKING_TOKENS
    assert groq["extra_body"] == {"reasoning_effort": "medium"}


def test_reflection_routes_groq_before_owner_cerebras(monkeypatch):
    monkeypatch.setattr(brain, "ENV_CEREBRAS_KEY", "owner-cerebras")
    monkeypatch.setattr(brain, "ENV_GROQ_LLM_KEY", "owner-groq")
    assert [route[0] for route in brain.fast_routes({})] == ["cerebras"]
    assert brain.fast_routes({}, reflect=True) == [
        ("groq", "owner-groq", brain.GROQ_LLM_FALLBACK),
        ("groq", "owner-groq", brain.GROQ_LLM_PRIMARY),
        ("cerebras", "owner-cerebras", brain.CEREBRAS_MODEL),
    ]


def test_reflection_never_spends_owner_groq_for_a_personal_cerebras_key(monkeypatch):
    monkeypatch.setattr(brain, "ENV_GROQ_LLM_KEY", "owner-groq")
    routes = brain.fast_routes({"cerebras": "perso-cerebras"}, reflect=True)
    assert routes == [("cerebras", "perso-cerebras", brain.CEREBRAS_MODEL)]


@pytest.mark.parametrize("stream", [False, True])
def test_demanding_question_uses_groq_120b_with_short_context(monkeypatch, stream):
    provider, create = fake_provider(stream=stream)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)
    prompt = "Vaut-il mieux embaucher un commis ou acheter un four mixte ?"
    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"message {i}"} for i in range(12)]

    async def run():
        kwargs = dict(history=history, keys={"groq_key": "fake-groq"})
        if stream:
            return [part async for part in brain.ask_sirius_stream(prompt, **kwargs)]
        return await brain.ask_sirius(prompt, **kwargs)

    asyncio.run(run())
    payload = create.call_args_list[0].kwargs
    assert payload["model"] == brain.GROQ_LLM_FALLBACK
    assert payload["extra_body"] == {"reasoning_effort": "medium"}
    assert payload["max_tokens"] == 1200 + brain.REFLECTION_THINKING_TOKENS
    assert payload["timeout"] == 15.0
    assert "MODE RÉFLEXION" in payload["messages"][0]["content"]
    assert [m["content"] for m in payload["messages"][1:-1]] == [f"message {i}" for i in range(6, 12)]


def test_partial_stream_failure_never_appends_another_model_answer(monkeypatch):
    class InterruptedStream:
        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Début de réponse."), finish_reason=None)])
            raise RuntimeError("Connection lost")

    provider, create = fake_provider(stream=True)
    create.return_value = InterruptedStream()
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)
    parts = []

    async def run():
        async for part in brain.ask_sirius_stream("Explique cette décision", keys={"groq_key": "fake-groq"}):
            parts.append(part)

    with pytest.raises(RuntimeError, match="Connection lost"):
        asyncio.run(run())
    assert parts == ["Début de réponse."]
    create.assert_awaited_once()


def test_groq_success_does_not_initialize_the_unused_kimi_fallback(monkeypatch):
    provider, create = fake_provider(stream=True)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: provider)
    kimi = AsyncMock(side_effect=AssertionError("Unused fallback"))
    monkeypatch.setattr(brain, "k3_client", kimi)

    async def run():
        return [part async for part in brain.ask_sirius_stream(
            "Explique cette décision", keys={"groq_key": "fake-groq", "k3": "fake-kimi"}
        )]

    assert asyncio.run(run()) == ["La décision utile. ", "Son explication."]
    create.assert_awaited_once()
    kimi.assert_not_called()


def test_empty_groq_stream_tries_kimi_once(monkeypatch, caplog):
    class EmptyStream:
        def __aiter__(self):
            return self.chunks()

        async def chunks(self):
            yield SimpleNamespace(choices=[])

    groq, create = fake_provider(stream=True)
    create.return_value = EmptyStream()
    kimi, kimi_create = fake_provider(stream=True)
    monkeypatch.setattr(brain, "AsyncOpenAI", lambda **kwargs: groq)
    monkeypatch.setattr(brain, "k3_client", lambda key: kimi)

    async def run():
        return [part async for part in brain.ask_sirius_stream(
            "Explique cette décision", mode="turbo",
            keys={"groq_key": "fake-groq", "k3": "fake-kimi"},
        )]

    assert asyncio.run(run()) == ["La décision utile. ", "Son explication."]
    create.assert_awaited_once()
    kimi_create.assert_awaited_once()
    assert "sans texte" in caplog.text
