// PDC project addition: logic extracted from Program.cs so it can be unit tested.
using System;
using Newtonsoft.Json;

namespace Worker
{
    public class Vote
    {
        public string VoterId { get; set; }
        public string Choice { get; set; }
    }

    public static class VoteProcessor
    {
        private class Message
        {
            [JsonProperty("voter_id")] public string VoterId { get; set; }
            [JsonProperty("vote")] public string Vote { get; set; }
        }

        public const string DefaultConnectionString = "Server=db;Username=postgres;Password=postgres;";

        /// Parses one message popped from the Redis "votes" list.
        /// Returns null for malformed JSON or a message without voter_id or vote,
        /// so a bad message is skipped instead of crashing the worker.
        public static Vote Parse(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            Message message;
            try
            {
                message = JsonConvert.DeserializeObject<Message>(json);
            }
            catch (JsonException)
            {
                return null;
            }
            if (message == null || string.IsNullOrWhiteSpace(message.VoterId) || string.IsNullOrWhiteSpace(message.Vote))
                return null;
            return new Vote { VoterId = message.VoterId, Choice = message.Vote };
        }

        /// Connection string from DB_CONNECTION (a Kubernetes Secret), else upstream's default.
        public static string ConnectionString(Func<string, string> getEnv = null)
        {
            getEnv ??= Environment.GetEnvironmentVariable;
            var value = getEnv("DB_CONNECTION");
            return string.IsNullOrWhiteSpace(value) ? DefaultConnectionString : value;
        }

        /// Redis host from REDIS_HOST, else upstream's "redis".
        public static string RedisHost(Func<string, string> getEnv = null)
        {
            getEnv ??= Environment.GetEnvironmentVariable;
            var value = getEnv("REDIS_HOST");
            return string.IsNullOrWhiteSpace(value) ? "redis" : value;
        }
    }
}
