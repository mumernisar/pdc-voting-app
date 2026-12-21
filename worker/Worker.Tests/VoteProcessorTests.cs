using System.Collections.Generic;
using Worker;
using Xunit;

namespace Worker.Tests
{
public class VoteProcessorTests
{
    [Fact]
    public void Parse_ReadsVoterAndChoice_FromVoteServiceMessage()
    {
        // Same shape the vote service pushes: json.dumps({'voter_id': ..., 'vote': ...})
        var vote = VoteProcessor.Parse("{\"voter_id\": \"3f2a9c\", \"vote\": \"a\"}");
        Assert.NotNull(vote);
        Assert.Equal("3f2a9c", vote.VoterId);
        Assert.Equal("a", vote.Choice);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("{\"vote\": \"a\"}")]
    [InlineData("{\"voter_id\": \"x\"}")]
    [InlineData("{\"voter_id\": \"\", \"vote\": \"b\"}")]
    public void Parse_ReturnsNull_ForMalformedMessages(string json)
    {
        Assert.Null(VoteProcessor.Parse(json));
    }

    [Fact]
    public void ConnectionString_UsesEnvironmentWhenSet()
    {
        var env = new Dictionary<string, string> { ["DB_CONNECTION"] = "Server=db;Username=u;Password=p;" };
        Assert.Equal("Server=db;Username=u;Password=p;", VoteProcessor.ConnectionString(k => env.GetValueOrDefault(k)));
    }

    [Fact]
    public void ConnectionString_FallsBackToUpstreamDefault()
    {
        Assert.Equal(VoteProcessor.DefaultConnectionString, VoteProcessor.ConnectionString(_ => null));
    }

    [Fact]
    public void RedisHost_DefaultsToRedisService()
    {
        Assert.Equal("redis", VoteProcessor.RedisHost(_ => null));
        Assert.Equal("redis.voting.svc", VoteProcessor.RedisHost(_ => "redis.voting.svc"));
    }
}
}
