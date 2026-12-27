import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { io } from "socket.io-client";
import App from "./App";

jest.mock("socket.io-client", () => ({ io: jest.fn() }));

let socket;
let handlers;
let track;

beforeEach(() => {
  handlers = {};
  socket = {
    connected: true,
    on: jest.fn((event, handler) => {
      handlers[event] = handler;
    }),
    off: jest.fn((event) => {
      delete handlers[event];
    }),
    emit: jest.fn(),
  };
  io.mockReturnValue(socket);

  // jsdom has no camera or microphone support
  track = { enabled: true, stop: jest.fn() };
  const stream = {
    getTracks: () => [track],
    getAudioTracks: () => [track],
    getVideoTracks: () => [],
  };
  navigator.mediaDevices = {
    getUserMedia: jest.fn().mockResolvedValue(stream),
  };
});

afterEach(() => {
  delete navigator.mediaDevices;
});

const renderApp = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

const mediaReady = () =>
  waitFor(() => expect(screen.getByRole("button", { name: "Mute" })).toBeEnabled());

const enterRoom = () => {
  userEvent.type(screen.getByPlaceholderText(/enter your email/i), "a@example.com");
  userEvent.type(screen.getByPlaceholderText(/enter room code/i), "42");
  userEvent.click(screen.getByRole("button", { name: /enter room/i }));
};

test("joins the room with the entered email and room code", async () => {
  renderApp();
  enterRoom();

  await mediaReady();
  expect(socket.emit).toHaveBeenCalledWith("join-room", {
    roomId: "42",
    emailId: "a@example.com",
  });

  act(() => handlers["joined-room"]({ roomId: "42" }));
  expect(screen.getByRole("status")).toHaveTextContent(/waiting for someone/i);
});

test("does not join when camera and microphone access is refused", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  navigator.mediaDevices.getUserMedia.mockRejectedValue(
    Object.assign(new Error("denied"), { name: "NotAllowedError" })
  );
  renderApp();
  enterRoom();

  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(socket.emit).not.toHaveBeenCalled();
});

test("mutes the microphone, and releases it on leaving", async () => {
  renderApp();
  enterRoom();

  await mediaReady();
  userEvent.click(screen.getByRole("button", { name: "Mute" }));
  expect(track.enabled).toBe(false);

  userEvent.click(screen.getByRole("button", { name: "Leave" }));
  expect(track.stop).toHaveBeenCalled();
  expect(socket.emit).toHaveBeenCalledWith("leave-room");
  expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument();
});

test("asks for an email when a room link is opened directly", () => {
  renderApp("/room/42");

  expect(screen.getByPlaceholderText(/enter your email/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/enter room code/i)).toHaveValue("42");
});

test("rejects an invalid email", () => {
  renderApp();
  userEvent.type(screen.getByLabelText("Email"), "123");
  userEvent.type(screen.getByLabelText("Room code"), "42");
  userEvent.click(screen.getByRole("button", { name: /enter room/i }));

  expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});
