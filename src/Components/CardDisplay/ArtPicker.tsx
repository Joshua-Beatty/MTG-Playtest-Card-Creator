import { Card } from "scryfall-api";
import useSWR from "swr";
import client from "../../tools/client";
import { Spinner, Image } from "@chakra-ui/react";
import "./ArtPicker.css"

/**
 * Lists other printings of a card. With `artOnly` it lists each distinct
 * artwork once and shows just the art, for cards drawn with a rendered template.
 */
function ArtPicker(props: { cardName: string, card: Card, setNewArt: (newCard: Card) => unknown, setCode: string, artOnly?: boolean }) {
    const unique = props.artOnly ? "art" : "prints";

    const { data, error, isLoading } = useSWR(`/cards/search?include_extras=true&unique=${unique}&order=released&is=highres&q=${encodeURIComponent(`-layout:art-series ${props.setCode ? `set:${props.setCode}` : ""} !"${props.cardName}"`)}`, async (url: string) => {
        if (!props.cardName)
            return null;
        const { data } = await client.get(url);
        return data
    })

    const front = (card: Card) => props.artOnly
        ? card?.image_uris?.art_crop || card?.card_faces?.[0]?.image_uris?.art_crop
        : card?.image_uris?.large || card?.card_faces?.[0]?.image_uris?.large;
    const showBack = (card: Card) => !props.artOnly && !!card?.card_faces?.[0]?.image_uris;
    const label = (card: Card) => props.artOnly && card.artist
        ? `${card.artist} — ${card.set_name} (${card.set.toLocaleUpperCase()})`
        : `${card.set_name} (${card.set.toLocaleUpperCase()})`;

    if (isLoading) {
        return (<Spinner />)
    }
    if (error) {
        return (<div style={{marginTop: "10px"}}> No prints found</div>)
    }

    return (
        <div>
            <div style={{ fontSize: "13px", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: "1%" }}>
                <div style={{ margin: "5px" }} className="cardHolder">
                    <div style={{ height: "2lh", display: "flex", alignItems: "flex-end" }}>{label(props.card)}</div>
                    <Image style={{ border: "solid lime 1px" }} src={front(props.card)} />
                    {showBack(props.card) ?
                        <div style={{ height: 0 }}><Image style={{
                            position: "relative",
                            width: "50%",
                            top: 0,
                            left: 0,
                            transform: "translate(100%,-100%)"
                        }} src={props.card?.card_faces?.[1]?.image_uris?.large}></Image></div>
                        : null}
                </div>
                {data?.data?.map((x: Card) => {
                    return (
                        <div style={{ margin: "5px" }} className="cardHolder" key={x.id}>
                            <div style={{ height: "2lh", display: "flex", alignItems: "flex-end" }}>{label(x)}</div>
                            <Image style={{ cursor: "pointer" }} src={front(x)} onClick={() => {
                                props.setNewArt(x);
                            }} />
                            {showBack(x) ?
                                <div style={{ height: 0 }}><Image style={{
                                    position: "relative",
                                    width: "50%",
                                    top: 0,
                                    left: 0,
                                    transform: "translate(100%,-100%)",
                                    pointerEvents: "none"
                                }} src={x?.card_faces?.[1]?.image_uris?.large}></Image></div>
                                : null}
                        </div>

                    )
                })}
            </div>
        </div>
    )
}

export default ArtPicker
